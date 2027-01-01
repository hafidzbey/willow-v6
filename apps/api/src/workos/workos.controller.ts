import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'
import { WorkOSService } from './workos.service'
import {
  createPageSchema,
  updatePageSchema,
  updatePageBlocksSchema,
  createPageVersionSchema,
  listPagesQuerySchema,
  createApprovalSchema,
  decideApprovalSchema,
  listApprovalsQuerySchema,
  type CreatePageInput,
  type UpdatePageInput,
  type UpdatePageBlocksInput,
  type CreatePageVersionInput,
  type ListPagesQuery,
  type CreateApprovalInput,
  type DecideApprovalInput,
  type ListApprovalsQuery,
} from './dto'

@Controller('workos')
@UseGuards(AuthGuard)
export class WorkOSController {
  constructor(private readonly workos: WorkOSService) {}

  // ── Pages & Block Editor ──────────────────────────────────────────

  @Post('pages')
  @HttpCode(201)
  async createPage(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createPageSchema)) body: CreatePageInput,
  ) {
    return this.workos.createPage(auth, body)
  }

  @Get('pages')
  async listPages(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(listPagesQuerySchema)) query: ListPagesQuery,
  ) {
    return this.workos.listPages(auth, query)
  }

  @Get('pages/:id')
  async getPage(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.workos.getPage(auth, id)
  }

  @Patch('pages/:id')
  async updatePage(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePageSchema)) body: UpdatePageInput,
  ) {
    return this.workos.updatePage(auth, id, body)
  }

  @Patch('pages/:id/blocks')
  async updatePageBlocks(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePageBlocksSchema)) body: UpdatePageBlocksInput,
  ) {
    return this.workos.updatePageBlocks(auth, id, body)
  }

  @Post('pages/:id/versions')
  @HttpCode(201)
  async createVersion(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createPageVersionSchema)) body: CreatePageVersionInput,
  ) {
    return this.workos.createVersion(auth, id, body)
  }

  @Get('pages/:id/versions')
  async listVersions(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.workos.listVersions(auth, id)
  }

  @Post('pages/:id/versions/:versionId/restore')
  @HttpCode(200)
  async restoreVersion(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
  ) {
    return this.workos.restoreVersion(auth, id, versionId)
  }

  @Delete('pages/:id')
  @HttpCode(200)
  async deletePage(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.workos.deletePage(auth, id)
  }

  // ── Team Approvals ────────────────────────────────────────────────

  @Post('approvals')
  @HttpCode(201)
  async createApproval(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createApprovalSchema)) body: CreateApprovalInput,
  ) {
    return this.workos.createApproval(auth, body)
  }

  @Get('approvals')
  async listApprovals(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(listApprovalsQuerySchema)) query: ListApprovalsQuery,
  ) {
    return this.workos.listApprovals(auth, query)
  }

  @Get('approvals/summary')
  async getApprovalSummary(
    @CurrentUser() auth: AuthContext,
    @Query('workspaceId') workspaceId: string,
  ) {
    return this.workos.getApprovalSummary(auth, workspaceId)
  }

  @Get('approvals/:id')
  async getApproval(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.workos.getApproval(auth, id)
  }

  @Post('approvals/:id/decide')
  @HttpCode(200)
  async decideApproval(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(decideApprovalSchema)) body: DecideApprovalInput,
  ) {
    return this.workos.decideApproval(auth, id, body)
  }

  @Post('approvals/:id/cancel')
  @HttpCode(200)
  async cancelApproval(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.workos.cancelApproval(auth, id)
  }
}
