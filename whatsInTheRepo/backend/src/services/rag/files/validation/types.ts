export type ContentValidationFailureReason =
  | "empty_content"
  | "binary_content"
  | "invalid_encoding"
  | "file_size_limit";

export type ContentValidationResult =
  | {
      valid: true;
      content: string;
      sizeBytes: number;
    }
  | {
      valid: false;
      reason: ContentValidationFailureReason;
    };
