export interface GoogleSignInRequest {
  code: string;
  redirectUri: string;
  timezone: string;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: 'admin' | 'member';
  status: 'active' | 'pending';
}

export interface AuthMeResponse {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  timezone: string;
  plan: string;
  tenantId: string;
  availableWorkspaces: WorkspaceSummary[];
}

export interface GoogleSignInResult {
  token: string;
  user: AuthMeResponse;
}

export interface IAuthService {
  googleSignIn(request: GoogleSignInRequest): Promise<GoogleSignInResult>;
  getMe(tenantId: string, userId: string, email: string): Promise<AuthMeResponse>;
}
