export interface HealthResponse {
  status: "ok";
  service: string;
  version: string;
  timestamp: string;
  uptimeSeconds: number;
  environment: string;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface ApiSuccessResponse<TData> {
  data: TData;
}

export interface AuthUserContext {
  userId: string;
  email: string;
  role?: "USER" | "ADMIN";
}
