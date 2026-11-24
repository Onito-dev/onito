import { CommunityModule } from './community/community.module';
import { TorobModule } from './torob/torob.module';
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { configuration } from "./config/configuration";
import { HealthModule } from "./health/health.module";
import { PrismaModule } from "./prisma/prisma.module";
import { AuditModule } from "./audit/audit.module";
import { AuthModule } from "./auth/auth.module";
import { UsersModule } from "./users/users.module";
import { RolesModule } from "./roles/roles.module";
import { ProductsModule } from "./products/products.module";
import { CatalogModule } from "./catalog/catalog.module";
import { PublishersModule } from "./publishers/publishers.module";
import { CustomersModule } from "./customers/customers.module";
import { PaymentPlansModule } from "./payment-plans/payment-plans.module";
import { OrdersModule } from "./orders/orders.module";
import { PaymentsModule } from "./payments/payments.module";
import { InstallmentsModule } from "./installments/installments.module";
import { CampaignsModule } from "./campaigns/campaigns.module";
import { InventoryModule } from "./inventory/inventory.module";
import { SettlementsModule } from "./settlements/settlements.module";
import { CouponsModule } from "./coupons/coupons.module";
import { ShippingModule } from "./shipping/shipping.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { ReportsModule } from "./reports/reports.module";
import { ApprovalsModule } from "./approvals/approvals.module";
import { ContentModule } from "./content/content.module";
import { CashbackModule } from "./cashback/cashback.module";
import { UploadsModule } from "./uploads/uploads.module";
import { SessionsModule } from "./sessions/sessions.module";
import { ToolsModule } from "./tools/tools.module";
import { MusicModule } from "./music/music.module";
import { RewardsModule } from './rewards/rewards.module';
import { ReviewsModule } from "./reviews/reviews.module";

/**
 * Modular Monolith — one deployable NestJS app; each domain owns its own
 * module (controller + service). No microservices: domains share the Prisma
 * service in-process and stay independently extensible.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    HealthModule,
    CommunityModule,
    TorobModule,
    // Global infrastructure
    PrismaModule,
    AuditModule,
    // Identity & RBAC
    AuthModule,
    UsersModule,
    RolesModule,
    // Catalog & CRM
    ProductsModule,
    UploadsModule,
    ReviewsModule,
    RewardsModule,
    MusicModule,
    ToolsModule,
    SessionsModule,
    CatalogModule,
    PublishersModule,
    CustomersModule,
    PaymentPlansModule,
    // Commerce (orders/payments/installments/coupons/shipping ✓)
    OrdersModule,
    PaymentsModule,
    InstallmentsModule,
    ShippingModule,
    CouponsModule,
    // Kickstarter (campaigns ✓ — Phase 5)
    CampaignsModule,
    // Business (settlements/reports/inventory/notifications ✓)
    InventoryModule,
    SettlementsModule,
    NotificationsModule,
    ReportsModule,
    // Content & governance (CMS ✓ / publisher change approvals ✓)
    ContentModule,
    ApprovalsModule,
    // System cashback — a ledger writer the money-in paths call (no controller)
    CashbackModule,
  ],
})
export class AppModule {}
