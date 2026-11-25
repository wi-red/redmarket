CREATE EXTENSION IF NOT EXISTS citext;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TYPE "public"."security_event_type" AS ENUM('login_success', 'login_failure', 'password_reset_request', 'password_reset', 'password_change', 'email_change', 'email_verified', 'oauth_link', 'session_revoked', 'account_deletion', 'import_token_created');--> statement-breakpoint
CREATE TYPE "public"."availability" AS ENUM('in_stock', 'out_of_stock', 'preorder', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."deal_source_kind" AS ENUM('rss', 'api');--> statement-breakpoint
CREATE TYPE "public"."identifier_type" AS ENUM('ean', 'mpn');--> statement-breakpoint
CREATE TYPE "public"."match_method" AS ENUM('ean', 'sku', 'mpn', 'fuzzy', 'manual', 'llm');--> statement-breakpoint
CREATE TYPE "public"."match_status" AS ENUM('matched', 'pending_review', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."review_status" AS ENUM('open', 'resolved');--> statement-breakpoint
CREATE TYPE "public"."source_status" AS ENUM('ok', 'error', 'disabled');--> statement-breakpoint
CREATE TABLE "account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider_id" varchar(50) NOT NULL,
	"account_id" varchar(255) NOT NULL,
	"password" text,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_provider_account_unique" UNIQUE("provider_id","account_id"),
	CONSTRAINT "account_oauth_tokens_always_null" CHECK ("account"."access_token" is null and "account"."refresh_token" is null and "account"."id_token" is null)
);
--> statement-breakpoint
CREATE TABLE "email_token_use" (
	"token_fingerprint" char(64) PRIMARY KEY NOT NULL,
	"purpose" varchar(50) NOT NULL,
	"used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "security_event" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"type" "security_event_type" NOT NULL,
	"ip_hash" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" text NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" varchar(45),
	"user_agent" varchar(512),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" "citext" NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"name" varchar(50) NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_active_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_image_always_null" CHECK ("user"."image" is null),
	CONSTRAINT "user_email_length" CHECK (length("user"."email"::text) <= 254)
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"email_notifications" boolean DEFAULT true NOT NULL,
	"push_notifications" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "category" (
	"id" smallint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "category_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 32767 START WITH 1 CACHE 1),
	"slug" varchar(50) NOT NULL,
	"name" varchar(100) NOT NULL,
	"specs_schema_version" smallint DEFAULT 1 NOT NULL,
	CONSTRAINT "category_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "deal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" smallint NOT NULL,
	"external_id" varchar(200) NOT NULL,
	"title" varchar(300) NOT NULL,
	"url" varchar(2048) NOT NULL,
	"price_cents" integer,
	"previous_price_cents" integer,
	"merchant_id" smallint,
	"product_id" uuid,
	"published_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deal_source_external_unique" UNIQUE("source_id","external_id"),
	CONSTRAINT "deal_url_https" CHECK ("deal"."url" like 'https://%'),
	CONSTRAINT "deal_price_non_negative" CHECK ("deal"."price_cents" is null or "deal"."price_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "deal_source" (
	"id" smallint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "deal_source_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 32767 START WITH 1 CACHE 1),
	"slug" varchar(50) NOT NULL,
	"name" varchar(100) NOT NULL,
	"kind" "deal_source_kind" NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"status" "source_status" DEFAULT 'ok' NOT NULL,
	"last_success_at" timestamp with time zone,
	CONSTRAINT "deal_source_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "match_review" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" uuid NOT NULL,
	"candidates" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reason" varchar(500) NOT NULL,
	"status" "review_status" DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "match_review_offer_id_unique" UNIQUE("offer_id")
);
--> statement-breakpoint
CREATE TABLE "merchant" (
	"id" smallint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "merchant_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 32767 START WITH 1 CACHE 1),
	"slug" varchar(50) NOT NULL,
	"name" varchar(100) NOT NULL,
	"country" char(2) NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"status" "source_status" DEFAULT 'ok' NOT NULL,
	"last_success_at" timestamp with time zone,
	"last_error" varchar(500),
	CONSTRAINT "merchant_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "normalization_stats" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"day" date NOT NULL,
	"method" varchar(20) NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "normalization_stats_day_method_unique" UNIQUE("day","method")
);
--> statement-breakpoint
CREATE TABLE "offer" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"merchant_id" smallint NOT NULL,
	"merchant_sku" varchar(200) NOT NULL,
	"product_id" uuid,
	"url" varchar(2048) NOT NULL,
	"affiliate_url" varchar(2048),
	"title" varchar(300) NOT NULL,
	"price_cents" integer NOT NULL,
	"currency" char(3) NOT NULL,
	"availability" "availability" DEFAULT 'unknown' NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"match_status" "match_status" DEFAULT 'pending_review' NOT NULL,
	"match_method" "match_method",
	"match_confidence" real,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offer_merchant_sku_unique" UNIQUE("merchant_id","merchant_sku"),
	CONSTRAINT "offer_price_non_negative" CHECK ("offer"."price_cents" >= 0),
	CONSTRAINT "offer_url_https" CHECK ("offer"."url" like 'https://%'),
	CONSTRAINT "offer_affiliate_url_https" CHECK ("offer"."affiliate_url" is null or "offer"."affiliate_url" like 'https://%'),
	CONSTRAINT "offer_match_confidence_range" CHECK ("offer"."match_confidence" is null or ("offer"."match_confidence" >= 0 and "offer"."match_confidence" <= 1))
);
--> statement-breakpoint
CREATE TABLE "price_history" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"offer_id" uuid NOT NULL,
	"price_cents" integer NOT NULL,
	"availability" "availability" NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_history_price_non_negative" CHECK ("price_history"."price_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "product" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category_id" smallint NOT NULL,
	"brand" varchar(100) NOT NULL,
	"model" varchar(200) NOT NULL,
	"slug" varchar(200) NOT NULL,
	"specs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "product_identifier" (
	"product_id" uuid NOT NULL,
	"type" "identifier_type" NOT NULL,
	"value" varchar(64) NOT NULL,
	CONSTRAINT "product_identifier_type_value_pk" PRIMARY KEY("type","value")
);
--> statement-breakpoint
CREATE TABLE "product_price_stats" (
	"product_id" uuid PRIMARY KEY NOT NULL,
	"best_price_cents" integer,
	"best_offer_id" uuid,
	"avg30d_cents" integer,
	"min30d_cents" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "security_event" ADD CONSTRAINT "security_event_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal" ADD CONSTRAINT "deal_source_id_deal_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."deal_source"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal" ADD CONSTRAINT "deal_merchant_id_merchant_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchant"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal" ADD CONSTRAINT "deal_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_review" ADD CONSTRAINT "match_review_offer_id_offer_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer" ADD CONSTRAINT "offer_merchant_id_merchant_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchant"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer" ADD CONSTRAINT "offer_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_history" ADD CONSTRAINT "price_history_offer_id_offer_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "product_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."category"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_identifier" ADD CONSTRAINT "product_identifier_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_price_stats" ADD CONSTRAINT "product_price_stats_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_price_stats" ADD CONSTRAINT "product_price_stats_best_offer_id_offer_id_fk" FOREIGN KEY ("best_offer_id") REFERENCES "public"."offer"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "email_token_use_expires_at_idx" ON "email_token_use" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "security_event_user_created_idx" ON "security_event" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "security_event_created_at_idx" ON "security_event" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_expires_at_idx" ON "session" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "verification_expires_at_idx" ON "verification" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "deal_published_at_idx" ON "deal" USING btree ("published_at");--> statement-breakpoint
CREATE INDEX "deal_product_id_idx" ON "deal" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "offer_product_id_idx" ON "offer" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "offer_match_status_idx" ON "offer" USING btree ("match_status");--> statement-breakpoint
CREATE INDEX "price_history_offer_recorded_idx" ON "price_history" USING btree ("offer_id","recorded_at");--> statement-breakpoint
CREATE INDEX "product_category_id_idx" ON "product" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "product_name_trgm_idx" ON "product" USING gin (("brand" || ' ' || "model") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "product_identifier_product_id_idx" ON "product_identifier" USING btree ("product_id");