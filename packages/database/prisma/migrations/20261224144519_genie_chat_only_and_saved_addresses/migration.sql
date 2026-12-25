-- AlterTable
ALTER TABLE "order_confirmations" ADD COLUMN     "channel" TEXT NOT NULL DEFAULT 'genie_chat',
ADD COLUMN     "chat_confirmed_at" TIMESTAMP(3),
ADD COLUMN     "conversation_id" TEXT,
ADD COLUMN     "high_value_approved_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "saved_addresses" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'Home',
    "recipient_name" TEXT NOT NULL,
    "phone" TEXT,
    "address_line" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saved_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_addresses_user_id_idx" ON "saved_addresses"("user_id");

-- CreateIndex
CREATE INDEX "saved_addresses_user_id_is_default_idx" ON "saved_addresses"("user_id", "is_default");

-- CreateIndex
CREATE INDEX "order_confirmations_conversation_id_idx" ON "order_confirmations"("conversation_id");

-- AddForeignKey
ALTER TABLE "saved_addresses" ADD CONSTRAINT "saved_addresses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
