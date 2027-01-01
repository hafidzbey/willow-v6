import { Module } from '@nestjs/common'
import { PrismaModule } from './prisma/prisma.module'
import { AuthzModule } from './authz/authz.module'
import { AuthModule } from './auth/auth.module'
import { UsersModule } from './users/users.module'
import { ContactsModule } from './contacts/contacts.module'
import { MediaModule } from './media/media.module'
import { CallsModule } from './calls/calls.module'
import { PaymentsModule } from './payments/payments.module'
import { MiniAppsModule } from './miniapps/miniapps.module'
import { NotificationsModule } from './notifications/notifications.module'
import { ConversationsModule } from './conversations/conversations.module'
import { GroupsModule } from './groups/groups.module'
import { OrganizationsModule } from './organizations/organizations.module'
import { WorkspacesModule } from './workspaces/workspaces.module'
import { OutboxModule } from './outbox/outbox.module'
import { RealtimeModule } from './realtime/realtime.module'
import { AiModule } from './ai/ai.module'
import { TasksModule } from './tasks/tasks.module'
import { RemindersModule } from './reminders/reminders.module'
import { AdminModule } from './admin/admin.module'
import { BusinessModule } from './business/business.module'
import { EcosystemModule } from './ecosystem/ecosystem.module'
import { SocialModule } from './social/social.module'
import { WorkOSModule } from './workos/workos.module'
import { CommerceModule } from './commerce/commerce.module'
import { ReportsModule } from './reports/reports.module'
import { PrivacyModule } from './privacy/privacy.module'
import { HealthController } from './health/health.controller'

/**
 * The module set as it actually stands after the snapshot reconciliation.
 *
 * MessagesModule, MediaModule, CallsModule, NotificationsModule, KnowledgeModule and SearchModule
 * are specified in docs/ARCHITECTURE.md and arrive in their own phases. They are
 * deliberately absent rather than stubbed — an empty module that returns nothing reads as
 * "built" in a file tree, and §90 forbids that.
 *
 * GroupsModule arrived with the group lifecycle routes (§5.1 G-01, G-02, G-08). Note what it is
 * not: it is not a second messaging module. A group is a `GROUP`-type `PERSONAL` conversation, so
 * its messages are sent and synced by `ConversationsModule` exactly as any other room's are, and
 * GroupsModule only owns the parts that are a group's own — its name, its members, and who
 * administers it.
 *
 * TasksModule and RemindersModule are S6 scope (docs/PLAN.md step 4). They are registered here
 * because they exist and are tested, not because S6 has been scheduled; their authorization has
 * not been reviewed.
 */
@Module({
  imports: [
    PrismaModule,
    AuthzModule,
    OutboxModule,
    AuthModule,
    UsersModule,
    ContactsModule,
    MediaModule,
    CallsModule,
    PaymentsModule,
    MiniAppsModule,
    NotificationsModule,
    OrganizationsModule,
    WorkspacesModule,
    ConversationsModule,
    GroupsModule,
    RealtimeModule,
    AiModule,
    TasksModule,
    RemindersModule,
    AdminModule,
    BusinessModule,
    EcosystemModule,
    SocialModule,
    WorkOSModule,
    CommerceModule,
    ReportsModule,
    PrivacyModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
