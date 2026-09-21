-- Tracks OTP requests delegated to the external sms-gateway. The code never
-- touches this backend — only the gateway's request id does.
CREATE TABLE "gateway_otp_requests" (
    "id" UUID NOT NULL,
    "request_id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'login',
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gateway_otp_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "gateway_otp_requests_request_id_key" ON "gateway_otp_requests"("request_id");
CREATE INDEX "gateway_otp_requests_phone_purpose_idx" ON "gateway_otp_requests"("phone", "purpose");
