-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "platform_owners" (
    "id" UUID NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_owners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_registry" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "max_students" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "school_registry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "module_entitlements" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "module_key" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "module_entitlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_status_history" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "from_status" TEXT NOT NULL,
    "to_status" TEXT NOT NULL,
    "changed_by" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "changed_at" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "school_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_actions" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "status" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_actions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "platform_owners_email_key" ON "platform_owners"("email");

-- CreateIndex
CREATE INDEX "school_registry_group_id_idx" ON "school_registry"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "module_entitlements_school_id_module_key_key" ON "module_entitlements"("school_id", "module_key");

-- CreateIndex
CREATE INDEX "school_status_history_school_id_changed_at_idx" ON "school_status_history"("school_id", "changed_at");

-- AddForeignKey
ALTER TABLE "module_entitlements" ADD CONSTRAINT "module_entitlements_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school_registry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_status_history" ADD CONSTRAINT "school_status_history_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school_registry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
