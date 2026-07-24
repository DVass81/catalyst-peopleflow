import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { fileTypeFromBuffer } from "file-type";
import mammoth from "mammoth";
import pdfParse from "pdf-parse";
import { withTenant } from "@catalyst/database";
import { z } from "zod";
import { AppError } from "./errors";
import type { Principal } from "./principal";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const allowedMimeTypes = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

const documentMetadata = z.object({
  documentId: z.uuid().optional(),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(1000).optional(),
  employeeVisible: z.boolean().default(false),
  audienceDepartmentIds: z.array(z.uuid()).max(100).default([]),
  audienceLocationIds: z.array(z.uuid()).max(100).default([]),
  audienceRoleKeys: z.array(z.string().trim().min(2).max(80)).max(50).default([]),
});

type DocumentMetadata = z.infer<typeof documentMetadata>;

function storageConfiguration() {
  const endpoint = process.env.OBJECT_STORAGE_ENDPOINT;
  const accessKeyId = process.env.OBJECT_STORAGE_ACCESS_KEY_ID;
  const secretAccessKey = process.env.OBJECT_STORAGE_SECRET_ACCESS_KEY;
  const bucket = process.env.OBJECT_STORAGE_BUCKET;
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) {
    throw new AppError(
      "OBJECT_STORAGE_NOT_CONFIGURED",
      "Private document storage is not configured.",
      503,
    );
  }
  return {
    bucket,
    client: new S3Client({
      endpoint,
      region: process.env.OBJECT_STORAGE_REGION || "auto",
      forcePathStyle: process.env.OBJECT_STORAGE_FORCE_PATH_STYLE === "true",
      credentials: { accessKeyId, secretAccessKey },
    }),
  };
}

function sanitizeFileName(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[^\w.\- ()]/g, "_")
    .slice(0, 180);
}

function parseList(value: FormDataEntryValue | null): string[] {
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    return value.split(",").map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

export function parseKnowledgeMetadata(form: FormData): DocumentMetadata {
  return documentMetadata.parse({
    documentId: typeof form.get("documentId") === "string" ? form.get("documentId") : undefined,
    title: form.get("title"),
    description: typeof form.get("description") === "string" ? form.get("description") : undefined,
    employeeVisible: form.get("employeeVisible") === "true",
    audienceDepartmentIds: parseList(form.get("audienceDepartmentIds")),
    audienceLocationIds: parseList(form.get("audienceLocationIds")),
    audienceRoleKeys: parseList(form.get("audienceRoleKeys")),
  });
}

async function validateFile(buffer: Buffer, declaredMimeType: string) {
  if (!allowedMimeTypes.has(declaredMimeType)) {
    throw new AppError(
      "UNSUPPORTED_DOCUMENT_TYPE",
      "Upload a PDF, DOCX, or plain-text document.",
      422,
    );
  }
  const detected = await fileTypeFromBuffer(buffer);
  if (declaredMimeType === "application/pdf" && detected?.mime !== "application/pdf") {
    throw new AppError("DOCUMENT_SIGNATURE_MISMATCH", "The PDF signature is invalid.", 422);
  }
  if (
    declaredMimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" &&
    detected?.ext !== "docx"
  ) {
    throw new AppError("DOCUMENT_SIGNATURE_MISMATCH", "The DOCX signature is invalid.", 422);
  }
  if (declaredMimeType === "text/plain" && buffer.includes(0)) {
    throw new AppError("DOCUMENT_SIGNATURE_MISMATCH", "The text document contains binary data.", 422);
  }
}

async function scanDocument(buffer: Buffer, mimeType: string) {
  const endpoint = process.env.MALWARE_SCANNER_URL;
  if (!endpoint) {
    if (
      process.env.NODE_ENV !== "production" &&
      process.env.CATALYST_DEMO_DOCUMENT_SCANNER === "true"
    ) {
      const sample = buffer.toString("utf8", 0, Math.min(buffer.length, 10_000));
      return {
        clean: !sample.includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE"),
        provider: "development-signature-scanner",
      };
    }
    throw new AppError(
      "MALWARE_SCANNER_NOT_CONFIGURED",
      "Document scanning is not configured. The file was not stored.",
      503,
    );
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": mimeType,
      ...(process.env.MALWARE_SCANNER_TOKEN
        ? { Authorization: `Bearer ${process.env.MALWARE_SCANNER_TOKEN}` }
        : {}),
    },
    body: Uint8Array.from(buffer).buffer,
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new AppError(
      "MALWARE_SCAN_FAILED",
      "The document scanner could not verify this file.",
      503,
    );
  }
  const result = (await response.json()) as { clean?: boolean; engine?: string };
  if (typeof result.clean !== "boolean") {
    throw new AppError("MALWARE_SCAN_FAILED", "The document scan result was invalid.", 503);
  }
  return { clean: result.clean, provider: result.engine || "configured-scanner" };
}

async function extractText(buffer: Buffer, mimeType: string): Promise<string> {
  if (mimeType === "text/plain") {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  }
  if (
    mimeType ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return (await mammoth.extractRawText({ buffer })).value;
  }
  return (await pdfParse(buffer)).text;
}

export function chunkKnowledgeText(value: string, targetCharacters = 1200): string[] {
  const normalized = value
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!normalized) return [];
  const paragraphs = normalized.split(/\n\n+/);
  const chunks: string[] = [];
  let current = "";
  for (const paragraph of paragraphs) {
    if (current && current.length + paragraph.length + 2 > targetCharacters) {
      chunks.push(current);
      current = "";
    }
    if (paragraph.length > targetCharacters) {
      const sentences = paragraph.split(/(?<=[.!?])\s+/);
      for (const sentence of sentences) {
        if (current && current.length + sentence.length + 1 > targetCharacters) {
          chunks.push(current);
          current = "";
        }
        current = current ? `${current} ${sentence}` : sentence;
      }
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
  }
  if (current) chunks.push(current);
  return chunks.filter((chunk) => chunk.trim().length >= 20);
}

async function validateAudience(
  principal: Principal,
  metadata: DocumentMetadata,
) {
  return withTenant(principal.tenantId, async (transaction) => {
    const [departments, locations] = await Promise.all([
      transaction.department.count({
        where: {
          tenantId: principal.tenantId,
          id: { in: metadata.audienceDepartmentIds },
          active: true,
        },
      }),
      transaction.location.count({
        where: {
          tenantId: principal.tenantId,
          id: { in: metadata.audienceLocationIds },
          active: true,
        },
      }),
    ]);
    if (
      departments !== metadata.audienceDepartmentIds.length ||
      locations !== metadata.audienceLocationIds.length
    ) {
      throw new AppError(
        "INVALID_DOCUMENT_AUDIENCE",
        "One or more audience filters are unavailable.",
        422,
      );
    }
  });
}

export async function createKnowledgeDocumentVersion(
  principal: Principal,
  form: FormData,
) {
  const metadata = parseKnowledgeMetadata(form);
  const upload = form.get("file");
  if (!(upload instanceof File)) {
    throw new AppError("DOCUMENT_REQUIRED", "Select a document to upload.", 400);
  }
  const configuredLimit = Number(process.env.MAX_DOCUMENT_BYTES || MAX_FILE_BYTES);
  const maxBytes =
    Number.isFinite(configuredLimit) && configuredLimit > 0
      ? Math.min(configuredLimit, MAX_FILE_BYTES)
      : MAX_FILE_BYTES;
  if (upload.size <= 0 || upload.size > maxBytes) {
    throw new AppError(
      "DOCUMENT_SIZE_INVALID",
      `Documents must be between 1 byte and ${Math.floor(maxBytes / 1_048_576)} MB.`,
      413,
    );
  }
  await validateAudience(principal, metadata);
  const buffer = Buffer.from(await upload.arrayBuffer());
  const mimeType = upload.type || "application/octet-stream";
  await validateFile(buffer, mimeType);
  const scan = await scanDocument(buffer, mimeType);
  if (!scan.clean) {
    throw new AppError(
      "DOCUMENT_INFECTED",
      "The document failed malware screening and was not stored.",
      422,
    );
  }
  let extracted: string;
  try {
    extracted = await extractText(buffer, mimeType);
  } catch {
    throw new AppError(
      "DOCUMENT_EXTRACTION_FAILED",
      "Text could not be extracted from this document.",
      422,
    );
  }
  const chunks = chunkKnowledgeText(extracted);
  if (!chunks.length) {
    throw new AppError(
      "DOCUMENT_EMPTY",
      "The document contains no usable policy text.",
      422,
    );
  }

  const checksumSha256 = createHash("sha256").update(buffer).digest("hex");
  const extension =
    mimeType === "application/pdf"
      ? "pdf"
      : mimeType === "text/plain"
        ? "txt"
        : "docx";
  const objectId = randomUUID();
  const storageKey = `${principal.tenantId}/knowledge/${objectId}.${extension}`;
  const storage = storageConfiguration();
  await storage.client.send(
    new PutObjectCommand({
      Bucket: storage.bucket,
      Key: storageKey,
      Body: buffer,
      ContentType: mimeType,
      ServerSideEncryption: "AES256",
      Metadata: { sha256: checksumSha256 },
    }),
  );

  try {
    return await withTenant(principal.tenantId, async (transaction) => {
      let document;
      let versionNumber = 1;
      if (metadata.documentId) {
        document = await transaction.knowledgeDocument.findFirst({
          where: {
            id: metadata.documentId,
            tenantId: principal.tenantId,
            retiredAt: null,
          },
        });
        if (!document) {
          throw new AppError("DOCUMENT_NOT_FOUND", "The policy document was not found.", 404);
        }
        const latest = await transaction.knowledgeDocumentVersion.aggregate({
          where: { tenantId: principal.tenantId, documentId: document.id },
          _max: { version: true },
        });
        versionNumber = (latest._max.version ?? 0) + 1;
        document = await transaction.knowledgeDocument.update({
          where: { id: document.id },
          data: {
            title: metadata.title,
            description: metadata.description,
            employeeVisible: metadata.employeeVisible,
            audienceDepartmentIds: metadata.audienceDepartmentIds,
            audienceLocationIds: metadata.audienceLocationIds,
            audienceRoleKeys: metadata.audienceRoleKeys,
          },
        });
      } else {
        document = await transaction.knowledgeDocument.create({
          data: {
            tenantId: principal.tenantId,
            title: metadata.title,
            description: metadata.description,
            employeeVisible: metadata.employeeVisible,
            audienceDepartmentIds: metadata.audienceDepartmentIds,
            audienceLocationIds: metadata.audienceLocationIds,
            audienceRoleKeys: metadata.audienceRoleKeys,
          },
        });
      }
      const version = await transaction.knowledgeDocumentVersion.create({
        data: {
          tenantId: principal.tenantId,
          documentId: document.id,
          version: versionNumber,
          state: "READY",
          sourceFileName: sanitizeFileName(upload.name),
          mimeType,
          storageKey,
          checksumSha256,
          byteSize: upload.size,
          scanState: "CLEAN",
          scanProvider: scan.provider,
        },
      });
      await transaction.knowledgeChunk.createMany({
        data: chunks.map((content, ordinal) => ({
          tenantId: principal.tenantId,
          versionId: version.id,
          ordinal,
          content,
          tokenCount: Math.ceil(content.split(/\s+/).length * 1.3),
        })),
      });
      await transaction.auditEvent.create({
        data: {
          tenantId: principal.tenantId,
          actorUserId: principal.actorUserId,
          eventType: "knowledge.version.ready",
          entityType: "KnowledgeDocumentVersion",
          entityId: version.id,
          source: "USER",
          metadata: {
            documentId: document.id,
            version: version.version,
            mimeType,
            byteSize: upload.size,
            chunkCount: chunks.length,
            scanProvider: scan.provider,
          },
        },
      });
      return {
        documentId: document.id,
        versionId: version.id,
        version: version.version,
        state: version.state,
        chunkCount: chunks.length,
      };
    });
  } catch (error) {
    await storage.client
      .send(new DeleteObjectCommand({ Bucket: storage.bucket, Key: storageKey }))
      .catch(() => undefined);
    throw error;
  }
}

export async function listKnowledgeDocuments(principal: Principal) {
  return withTenant(principal.tenantId, async (transaction) => {
    const records = await transaction.knowledgeDocument.findMany({
      where: { tenantId: principal.tenantId, retiredAt: null },
      include: {
        versions: {
          orderBy: { version: "desc" },
          take: 5,
          include: { _count: { select: { chunks: true } } },
        },
      },
      orderBy: { updatedAt: "desc" },
    });
    return records.map((document) => ({
      id: document.id,
      title: document.title,
      description: document.description,
      employeeVisible: document.employeeVisible,
      audience: {
        departmentIds: document.audienceDepartmentIds,
        locationIds: document.audienceLocationIds,
        roleKeys: document.audienceRoleKeys,
      },
      versions: document.versions.map((version) => ({
        id: version.id,
        version: version.version,
        state: version.state,
        fileName: version.sourceFileName,
        mimeType: version.mimeType,
        byteSize: version.byteSize,
        scanState: version.scanState,
        chunks: version._count.chunks,
        publishedAt: version.publishedAt?.toISOString() ?? null,
        createdAt: version.createdAt.toISOString(),
      })),
    }));
  });
}

export async function publishKnowledgeDocumentVersion(
  principal: Principal,
  documentId: string,
  versionId: string,
) {
  return withTenant(principal.tenantId, async (transaction) => {
    const existing = await transaction.knowledgeDocumentVersion.findFirst({
      where: {
        id: versionId,
        documentId,
        tenantId: principal.tenantId,
        state: "PUBLISHED",
      },
    });
    if (existing) {
      return {
        id: existing.id,
        documentId,
        version: existing.version,
        state: existing.state,
        publishedAt: existing.publishedAt?.toISOString(),
        replayed: true,
      };
    }
    const version = await transaction.knowledgeDocumentVersion.findFirst({
      where: {
        id: versionId,
        documentId,
        tenantId: principal.tenantId,
        state: "READY",
        scanState: "CLEAN",
        document: { employeeVisible: true, retiredAt: null },
      },
      include: { _count: { select: { chunks: true } } },
    });
    if (!version) {
      throw new AppError(
        "KNOWLEDGE_VERSION_NOT_READY",
        "Only a clean, employee-visible, ready version can be published.",
        422,
      );
    }
    if (!version._count.chunks) {
      throw new AppError(
        "KNOWLEDGE_VERSION_EMPTY",
        "A policy version must contain extracted text before publication.",
        422,
      );
    }
    await transaction.knowledgeDocumentVersion.updateMany({
      where: {
        tenantId: principal.tenantId,
        documentId,
        state: "PUBLISHED",
        id: { not: version.id },
      },
      data: { state: "RETIRED", retiredAt: new Date() },
    });
    const published = await transaction.knowledgeDocumentVersion.update({
      where: { id: version.id },
      data: {
        state: "PUBLISHED",
        publishedAt: new Date(),
        publishedByUserId: principal.actorUserId,
      },
    });
    await transaction.auditEvent.create({
      data: {
        tenantId: principal.tenantId,
        actorUserId: principal.actorUserId,
        eventType: "knowledge.version.published",
        entityType: "KnowledgeDocumentVersion",
        entityId: version.id,
        source: "USER",
        metadata: { documentId, version: version.version },
      },
    });
    return {
      id: published.id,
      documentId,
      version: published.version,
      state: published.state,
      publishedAt: published.publishedAt?.toISOString(),
      replayed: false,
    };
  });
}
