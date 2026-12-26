import type { ErrorObject } from "ajv";

export function formatSchemaErrors(errors: readonly ErrorObject[] | null | undefined): string {
  return errors?.map(({ instancePath, message }) => `data${instancePath} ${message}`).join(", ") || "No errors";
}
