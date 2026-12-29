-- CreateEnum
CREATE TYPE "RoleName" AS ENUM ('CITIZEN', 'ADMIN', 'DEPARTMENT_OPERATOR');

-- CreateEnum
CREATE TYPE "ApplicationStatusType" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'ACTION_REQUIRED', 'APPROVED', 'REJECTED', 'COMPLETED', 'FAILED_SYNC', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DocumentVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "DocumentScanStatus" AS ENUM ('PENDING', 'CLEAN', 'QUARANTINED', 'ERROR');

-- CreateEnum
CREATE TYPE "ConsentStatus" AS ENUM ('REQUESTED', 'GRANTED', 'DENIED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "IntegrationEnvironment" AS ENUM ('MOCK', 'SANDBOX', 'OFFICIAL');

-- CreateEnum
CREATE TYPE "IntegrationType" AS ENUM ('MOCK_SIMULATION', 'PUBLIC_OPEN_DATA', 'OFFICIAL_SANDBOX', 'PARTNER_ONLY', 'REDIRECT_ONLY');

-- CreateEnum
CREATE TYPE "APIProtocol" AS ENUM ('REST', 'SOAP_XML');

-- CreateEnum
CREATE TYPE "HealthStatus" AS ENUM ('HEALTHY', 'DEGRADED', 'UNHEALTHY');

-- CreateEnum
CREATE TYPE "VerificationTokenType" AS ENUM ('EMAIL_VERIFICATION', 'MOBILE_VERIFICATION');

-- CreateEnum
CREATE TYPE "DigiLockerStatus" AS ENUM ('CONNECTED', 'EXPIRED', 'REVOKED', 'DISCONNECTED');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('INFO', 'SUCCESS', 'WARNING', 'ALERT', 'SECURITY');

-- CreateEnum
CREATE TYPE "GrievanceStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "GrievanceUrgency" AS ENUM ('NORMAL', 'URGENT', 'CRITICAL');

-- CreateTable
CREATE TABLE "roles" (
    "role_id" TEXT NOT NULL,
    "name" "RoleName" NOT NULL,
    "description" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("role_id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "permission_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("permission_id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" TEXT NOT NULL,
    "permission_id" TEXT NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "users" (
    "user_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "mobile_number" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "RoleName" NOT NULL DEFAULT 'CITIZEN',
    "role_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_suspended" BOOLEAN NOT NULL DEFAULT false,
    "is_email_verified" BOOLEAN NOT NULL DEFAULT false,
    "is_mobile_verified" BOOLEAN NOT NULL DEFAULT false,
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMP(3),
    "last_login_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "session_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "refresh_token_hash" TEXT NOT NULL,
    "family_id" TEXT NOT NULL,
    "user_agent" TEXT,
    "ip_address" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("session_id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "reset_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("reset_id")
);

-- CreateTable
CREATE TABLE "verification_tokens" (
    "verification_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" "VerificationTokenType" NOT NULL,
    "target" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "verified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_tokens_pkey" PRIMARY KEY ("verification_id")
);

-- CreateTable
CREATE TABLE "citizen_profiles" (
    "profile_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "dob" TEXT NOT NULL,
    "gender" TEXT NOT NULL DEFAULT 'Not Specified',
    "demo_address" TEXT NOT NULL DEFAULT '',
    "district" TEXT NOT NULL DEFAULT '',
    "state" TEXT NOT NULL DEFAULT '',
    "prototype_cit_id" TEXT NOT NULL,
    "annual_income" DOUBLE PRECISION,
    "category" TEXT,
    "employment_status" TEXT,
    "education_level" TEXT,
    "college_attendance" DOUBLE PRECISION,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "citizen_profiles_pkey" PRIMARY KEY ("profile_id")
);

-- CreateTable
CREATE TABLE "documents" (
    "document_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "original_filename" TEXT NOT NULL DEFAULT 'document.pdf',
    "mime_type" TEXT NOT NULL DEFAULT 'application/pdf',
    "size_bytes" INTEGER NOT NULL DEFAULT 0,
    "storage_provider" TEXT NOT NULL DEFAULT 'LOCAL_PRIVATE',
    "storage_uri" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "scan_status" "DocumentScanStatus" NOT NULL DEFAULT 'PENDING',
    "verification_status" "DocumentVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "issuer" TEXT,
    "source" TEXT NOT NULL DEFAULT 'UPLOAD',
    "expiry" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("document_id")
);

-- CreateTable
CREATE TABLE "document_verifications" (
    "verification_id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "reviewer_id" TEXT,
    "status" "DocumentVerificationStatus" NOT NULL,
    "remarks" TEXT,
    "verified_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_verifications_pkey" PRIMARY KEY ("verification_id")
);

-- CreateTable
CREATE TABLE "digilocker_connections" (
    "connection_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "status" "DigiLockerStatus" NOT NULL DEFAULT 'DISCONNECTED',
    "integration_mode" "IntegrationType" NOT NULL DEFAULT 'MOCK_SIMULATION',
    "access_token_encrypted" TEXT,
    "refresh_token_encrypted" TEXT,
    "scopes" TEXT NOT NULL DEFAULT '[]',
    "expires_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "digilocker_connections_pkey" PRIMARY KEY ("connection_id")
);

-- CreateTable
CREATE TABLE "api_registries" (
    "api_registry_id" TEXT NOT NULL,
    "service_name" TEXT NOT NULL,
    "base_url" TEXT NOT NULL,
    "docs_url" TEXT NOT NULL,
    "api_version" TEXT NOT NULL DEFAULT 'v1',
    "protocol" "APIProtocol" NOT NULL DEFAULT 'REST',
    "environment" "IntegrationEnvironment" NOT NULL DEFAULT 'MOCK',
    "auth_type" TEXT NOT NULL DEFAULT 'API_KEY',
    "access_class" TEXT NOT NULL DEFAULT 'RESTRICTED',
    "data_class" TEXT NOT NULL DEFAULT 'CANONICAL_JSON',
    "timeout_ms" INTEGER NOT NULL DEFAULT 5000,
    "retry_count" INTEGER NOT NULL DEFAULT 2,
    "health" "HealthStatus" NOT NULL DEFAULT 'HEALTHY',
    "last_success_at" TIMESTAMP(3),
    "simulate_failure" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "api_registries_pkey" PRIMARY KEY ("api_registry_id")
);

-- CreateTable
CREATE TABLE "government_services" (
    "service_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "department" TEXT NOT NULL DEFAULT 'General Administration',
    "category" TEXT NOT NULL,
    "integration_type" "IntegrationType" NOT NULL DEFAULT 'MOCK_SIMULATION',
    "state" TEXT NOT NULL DEFAULT 'Central/State Neutral',
    "required_documents" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "fee_info" TEXT,
    "procedure" TEXT,
    "processing_time" TEXT,
    "official_url" TEXT,
    "availability_status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "api_registry_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "government_services_pkey" PRIMARY KEY ("service_id")
);

-- CreateTable
CREATE TABLE "service_bookmarks" (
    "bookmark_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "service_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_bookmarks_pkey" PRIMARY KEY ("bookmark_id")
);

-- CreateTable
CREATE TABLE "eligibility_rules" (
    "rule_id" TEXT NOT NULL,
    "service_id" TEXT,
    "scheme_code" TEXT NOT NULL,
    "scheme_title" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "benefit" TEXT NOT NULL,
    "description" TEXT,
    "criteria" JSONB NOT NULL,
    "effective_from" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "eligibility_rules_pkey" PRIMARY KEY ("rule_id")
);

-- CreateTable
CREATE TABLE "eligibility_check_history" (
    "check_id" TEXT NOT NULL,
    "user_id" TEXT,
    "rule_id" TEXT,
    "scheme_code" TEXT NOT NULL,
    "rule_version" INTEGER NOT NULL DEFAULT 1,
    "inputs" JSONB NOT NULL,
    "is_eligible" BOOLEAN NOT NULL,
    "reasons" JSONB NOT NULL,
    "missing_fields" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eligibility_check_history_pkey" PRIMARY KEY ("check_id")
);

-- CreateTable
CREATE TABLE "consent_records" (
    "consent_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "recipient_service_id" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "requested_fields" TEXT NOT NULL,
    "status" "ConsentStatus" NOT NULL DEFAULT 'GRANTED',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "renewed_from_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consent_records_pkey" PRIMARY KEY ("consent_id")
);

-- CreateTable
CREATE TABLE "service_applications" (
    "application_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "service_id" TEXT NOT NULL,
    "external_ref" TEXT NOT NULL,
    "canonical_status" "ApplicationStatusType" NOT NULL DEFAULT 'DRAFT',
    "consent_id" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "form_data" TEXT NOT NULL,
    "rejection_reason" TEXT,
    "submitted_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "reapplied_from_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_applications_pkey" PRIMARY KEY ("application_id")
);

-- CreateTable
CREATE TABLE "application_status_history" (
    "status_id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "canonical_status" "ApplicationStatusType" NOT NULL,
    "provider_status" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_status_history_pkey" PRIMARY KEY ("status_id")
);

-- CreateTable
CREATE TABLE "api_transactions" (
    "transaction_id" TEXT NOT NULL,
    "trace_id" TEXT NOT NULL,
    "api_registry_id" TEXT,
    "redacted_request_hash" TEXT NOT NULL,
    "response_status" INTEGER NOT NULL,
    "latency_ms" INTEGER NOT NULL,
    "outcome" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_transactions_pkey" PRIMARY KEY ("transaction_id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "audit_id" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "trace_id" TEXT NOT NULL,
    "redacted_metadata" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("audit_id")
);

-- CreateTable
CREATE TABLE "activity_logs" (
    "activity_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "summary" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_logs_pkey" PRIMARY KEY ("activity_id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "notification_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL DEFAULT 'INFO',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("notification_id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "preference_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "in_app_enabled" BOOLEAN NOT NULL DEFAULT true,
    "email_enabled" BOOLEAN NOT NULL DEFAULT true,
    "sms_enabled" BOOLEAN NOT NULL DEFAULT false,
    "security_alerts" BOOLEAN NOT NULL DEFAULT true,
    "application_alerts" BOOLEAN NOT NULL DEFAULT true,
    "document_alerts" BOOLEAN NOT NULL DEFAULT true,
    "consent_alerts" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("preference_id")
);

-- CreateTable
CREATE TABLE "grievances" (
    "grievance_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "district_area" TEXT NOT NULL,
    "urgency" "GrievanceUrgency" NOT NULL DEFAULT 'NORMAL',
    "status" "GrievanceStatus" NOT NULL DEFAULT 'OPEN',
    "reference_no" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "grievances_pkey" PRIMARY KEY ("grievance_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_mobile_number_key" ON "users"("mobile_number");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE INDEX "users_is_active_is_suspended_idx" ON "users"("is_active", "is_suspended");

-- CreateIndex
CREATE UNIQUE INDEX "user_sessions_refresh_token_hash_key" ON "user_sessions"("refresh_token_hash");

-- CreateIndex
CREATE INDEX "user_sessions_user_id_idx" ON "user_sessions"("user_id");

-- CreateIndex
CREATE INDEX "user_sessions_family_id_idx" ON "user_sessions"("family_id");

-- CreateIndex
CREATE INDEX "user_sessions_expires_at_idx" ON "user_sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "password_reset_tokens_user_id_idx" ON "password_reset_tokens"("user_id");

-- CreateIndex
CREATE INDEX "password_reset_tokens_expires_at_idx" ON "password_reset_tokens"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "verification_tokens_token_hash_key" ON "verification_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "verification_tokens_user_id_type_idx" ON "verification_tokens"("user_id", "type");

-- CreateIndex
CREATE INDEX "verification_tokens_expires_at_idx" ON "verification_tokens"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "citizen_profiles_user_id_key" ON "citizen_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "citizen_profiles_prototype_cit_id_key" ON "citizen_profiles"("prototype_cit_id");

-- CreateIndex
CREATE INDEX "documents_user_id_deleted_at_idx" ON "documents"("user_id", "deleted_at");

-- CreateIndex
CREATE INDEX "documents_verification_status_idx" ON "documents"("verification_status");

-- CreateIndex
CREATE INDEX "documents_expiry_idx" ON "documents"("expiry");

-- CreateIndex
CREATE INDEX "document_verifications_document_id_idx" ON "document_verifications"("document_id");

-- CreateIndex
CREATE INDEX "document_verifications_reviewer_id_idx" ON "document_verifications"("reviewer_id");

-- CreateIndex
CREATE UNIQUE INDEX "digilocker_connections_user_id_key" ON "digilocker_connections"("user_id");

-- CreateIndex
CREATE INDEX "api_registries_environment_health_idx" ON "api_registries"("environment", "health");

-- CreateIndex
CREATE UNIQUE INDEX "government_services_code_key" ON "government_services"("code");

-- CreateIndex
CREATE INDEX "government_services_category_idx" ON "government_services"("category");

-- CreateIndex
CREATE INDEX "government_services_state_idx" ON "government_services"("state");

-- CreateIndex
CREATE INDEX "government_services_department_idx" ON "government_services"("department");

-- CreateIndex
CREATE INDEX "government_services_availability_status_idx" ON "government_services"("availability_status");

-- CreateIndex
CREATE INDEX "service_bookmarks_user_id_idx" ON "service_bookmarks"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_bookmarks_user_id_service_id_key" ON "service_bookmarks"("user_id", "service_id");

-- CreateIndex
CREATE INDEX "eligibility_rules_scheme_code_is_active_idx" ON "eligibility_rules"("scheme_code", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "eligibility_rules_scheme_code_version_key" ON "eligibility_rules"("scheme_code", "version");

-- CreateIndex
CREATE INDEX "eligibility_check_history_user_id_created_at_idx" ON "eligibility_check_history"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "eligibility_check_history_scheme_code_idx" ON "eligibility_check_history"("scheme_code");

-- CreateIndex
CREATE INDEX "consent_records_user_id_recipient_service_id_status_idx" ON "consent_records"("user_id", "recipient_service_id", "status");

-- CreateIndex
CREATE INDEX "consent_records_expires_at_idx" ON "consent_records"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "service_applications_external_ref_key" ON "service_applications"("external_ref");

-- CreateIndex
CREATE UNIQUE INDEX "service_applications_idempotency_key_key" ON "service_applications"("idempotency_key");

-- CreateIndex
CREATE INDEX "service_applications_user_id_canonical_status_idx" ON "service_applications"("user_id", "canonical_status");

-- CreateIndex
CREATE INDEX "service_applications_service_id_idx" ON "service_applications"("service_id");

-- CreateIndex
CREATE INDEX "service_applications_created_at_idx" ON "service_applications"("created_at");

-- CreateIndex
CREATE INDEX "application_status_history_application_id_created_at_idx" ON "application_status_history"("application_id", "created_at");

-- CreateIndex
CREATE INDEX "api_transactions_trace_id_idx" ON "api_transactions"("trace_id");

-- CreateIndex
CREATE INDEX "api_transactions_api_registry_id_created_at_idx" ON "api_transactions"("api_registry_id", "created_at");

-- CreateIndex
CREATE INDEX "api_transactions_outcome_idx" ON "api_transactions"("outcome");

-- CreateIndex
CREATE INDEX "audit_logs_trace_id_idx" ON "audit_logs"("trace_id");

-- CreateIndex
CREATE INDEX "audit_logs_actor_idx" ON "audit_logs"("actor");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- CreateIndex
CREATE INDEX "audit_logs_timestamp_idx" ON "audit_logs"("timestamp");

-- CreateIndex
CREATE INDEX "activity_logs_user_id_created_at_idx" ON "activity_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_is_read_created_at_idx" ON "notifications"("user_id", "is_read", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_user_id_key" ON "notification_preferences"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "grievances_reference_no_key" ON "grievances"("reference_no");

-- CreateIndex
CREATE INDEX "grievances_user_id_status_idx" ON "grievances"("user_id", "status");

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("role_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("permission_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("role_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_tokens" ADD CONSTRAINT "verification_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citizen_profiles" ADD CONSTRAINT "citizen_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_verifications" ADD CONSTRAINT "document_verifications_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("document_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_verifications" ADD CONSTRAINT "document_verifications_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "digilocker_connections" ADD CONSTRAINT "digilocker_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "government_services" ADD CONSTRAINT "government_services_api_registry_id_fkey" FOREIGN KEY ("api_registry_id") REFERENCES "api_registries"("api_registry_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_bookmarks" ADD CONSTRAINT "service_bookmarks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_bookmarks" ADD CONSTRAINT "service_bookmarks_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "government_services"("service_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_rules" ADD CONSTRAINT "eligibility_rules_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "government_services"("service_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_check_history" ADD CONSTRAINT "eligibility_check_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_check_history" ADD CONSTRAINT "eligibility_check_history_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "eligibility_rules"("rule_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_recipient_service_id_fkey" FOREIGN KEY ("recipient_service_id") REFERENCES "government_services"("service_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_applications" ADD CONSTRAINT "service_applications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_applications" ADD CONSTRAINT "service_applications_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "government_services"("service_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_applications" ADD CONSTRAINT "service_applications_consent_id_fkey" FOREIGN KEY ("consent_id") REFERENCES "consent_records"("consent_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_status_history" ADD CONSTRAINT "application_status_history_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "service_applications"("application_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_transactions" ADD CONSTRAINT "api_transactions_api_registry_id_fkey" FOREIGN KEY ("api_registry_id") REFERENCES "api_registries"("api_registry_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grievances" ADD CONSTRAINT "grievances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
