declare module "#core-report-validators" {
  export const validateArchitecture: import("ajv").ValidateFunction<import("../analysis/ReportParser").ArchitectureReport>;
  export const validateDoctor: import("ajv").ValidateFunction<import("../analysis/ReportParser").DoctorReport>;
}

declare module "#core-live-validators" {
  export const validateCapabilities: import("ajv").ValidateFunction<import("../core/CoreData").Capabilities>;
  export const validateLive: import("ajv").ValidateFunction<import("../core/CoreData").CoreLiveDocument>;
}
