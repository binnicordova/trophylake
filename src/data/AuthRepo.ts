export interface AuthUser {
  /** Stable per-install id. Anonymous until a Firebase adapter exists. */
  uid: string;
  isAnonymous: boolean;
}

export interface AuthRepo {
  /** Returns the current user, creating an anonymous one on first launch. */
  ensureUser(): Promise<AuthUser>;
}
