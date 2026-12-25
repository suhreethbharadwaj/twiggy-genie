import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodType, ZodTypeDef } from "zod";
import { AppError } from "./error-handler.js";

function formatIssues(issues: ReadonlyArray<{ path: (string | number)[]; message: string }>) {
  return issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message
  }));
}

export function validateBody<T>(schema: ZodType<T, ZodTypeDef, unknown>): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(
        new AppError(400, "VALIDATION_ERROR", "Invalid request body.", {
          issues: formatIssues(result.error.issues)
        })
      );
      return;
    }
    req.body = result.data;
    next();
  };
}

export function validateQuery<T>(schema: ZodType<T, ZodTypeDef, unknown>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      next(
        new AppError(400, "VALIDATION_ERROR", "Invalid query parameters.", {
          issues: formatIssues(result.error.issues)
        })
      );
      return;
    }
    res.locals.validatedQuery = result.data;
    next();
  };
}

export function validateParams<T>(schema: ZodType<T, ZodTypeDef, unknown>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      next(
        new AppError(400, "VALIDATION_ERROR", "Invalid route parameters.", {
          issues: formatIssues(result.error.issues)
        })
      );
      return;
    }
    res.locals.validatedParams = result.data;
    next();
  };
}
