import { SetMetadata } from "@nestjs/common";

export const PERMISSIONS_KEY = "onito:permissions";

/** Declare the permissions required to call a handler. Enforced by PermissionsGuard. */
export const Permissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);