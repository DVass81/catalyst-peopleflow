export interface EmployeePolicyAudience {
  tenantId: string;
  departmentId: string;
  locationId: string;
  roleKeys: string[];
}

export interface PolicyAudienceRule {
  tenantId: string;
  employeeVisible: boolean;
  versionState: string;
  scanState: string;
  departmentIds: string[];
  locationIds: string[];
  roleKeys: string[];
}

export function isPolicyAudienceAuthorized(
  employee: EmployeePolicyAudience,
  policy: PolicyAudienceRule,
): boolean {
  if (
    policy.tenantId !== employee.tenantId ||
    !policy.employeeVisible ||
    policy.versionState !== "PUBLISHED" ||
    policy.scanState !== "CLEAN"
  ) {
    return false;
  }
  return (
    (!policy.departmentIds.length ||
      policy.departmentIds.includes(employee.departmentId)) &&
    (!policy.locationIds.length ||
      policy.locationIds.includes(employee.locationId)) &&
    (!policy.roleKeys.length ||
      policy.roleKeys.some((role) => employee.roleKeys.includes(role)))
  );
}
