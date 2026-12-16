import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { VerifiedJwt } from '../auth/jwt-payload.js';
import type {
  W9AnswerImageRecord,
  W9AttachmentRecord,
  W9PhotoRecord,
  W9Uas7Record,
} from './legacy-w9.repository.js';
import { LegacyW9Service, type UploadedImageFile } from './legacy-w9.service.js';

@ApiTags('legacy-w9')
@ApiBearerAuth()
@Controller()
export class LegacyW9Controller {
  constructor(private readonly w9: LegacyW9Service) {}

  // ---- Image Attachments ----

  @Post('image-attachments/upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 15 * 1024 * 1024 } }))
  uploadSingle(
    @CurrentUser() user: VerifiedJwt,
    @UploadedFile() file: UploadedImageFile | undefined,
    @Body() body: unknown,
    @Headers('content-type') contentType?: string,
  ): Promise<W9AttachmentRecord> {
    return this.w9.uploadSingle(Number(user.sub), Number(user.role_id), file, body, contentType);
  }

  @Post('image-attachments/upload-multiple')
  @UseInterceptors(FilesInterceptor('images[]', 20, { limits: { fileSize: 15 * 1024 * 1024 } }))
  uploadMultiple(
    @CurrentUser() user: VerifiedJwt,
    @UploadedFiles() files: UploadedImageFile[] | undefined,
    @Body() body: unknown,
    @Headers('content-type') contentType?: string,
  ): Promise<W9AttachmentRecord[]> {
    return this.w9.uploadMultiple(Number(user.sub), Number(user.role_id), files, body, contentType);
  }

  @Get('image-attachments/user/:userId')
  listAttachmentsByUser(
    @CurrentUser() user: VerifiedJwt,
    @Param('userId') userId: string,
  ): Promise<W9AttachmentRecord[]> {
    return this.w9.listAttachmentsByUser(Number(user.sub), Number(user.role_id), userId);
  }

  @Get('image-attachments/view/:id')
  viewAttachment(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
  ): Promise<StreamableFile> {
    return this.w9.viewAttachment(Number(user.sub), Number(user.role_id), id);
  }

  @Delete('image-attachments/:id')
  async deleteAttachment(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
  ): Promise<Record<string, never>> {
    await this.w9.deleteAttachment(Number(user.sub), Number(user.role_id), id);
    return {};
  }

  // ---- Lesion Photos ----

  @Post('lesion-photos')
  createPhoto(@CurrentUser() user: VerifiedJwt, @Body() body: unknown): Promise<W9PhotoRecord> {
    return this.w9.createPhoto(Number(user.sub), Number(user.role_id), body);
  }

  @Get('lesion-photos/location/:locationId')
  listPhotosByLocation(
    @CurrentUser() user: VerifiedJwt,
    @Param('locationId') locationId: string,
  ): Promise<W9PhotoRecord[]> {
    return this.w9.listPhotosByLocation(Number(user.sub), Number(user.role_id), locationId);
  }

  @Patch('lesion-photos/:id/milestone')
  updatePhotoMilestone(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<W9PhotoRecord> {
    return this.w9.updatePhotoMilestone(Number(user.sub), Number(user.role_id), id, body);
  }

  @Delete('lesion-photos/:id')
  async deletePhoto(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
  ): Promise<Record<string, never>> {
    await this.w9.deletePhoto(Number(user.sub), Number(user.role_id), id);
    return {};
  }

  // ---- Answer Images ----

  @Post('answer-images/bulk')
  bulkCreateAnswerImages(
    @CurrentUser() user: VerifiedJwt,
    @Body() body: unknown,
  ): Promise<{ count: string; items: W9AnswerImageRecord[] }> {
    return this.w9.bulkCreateAnswerImages(Number(user.sub), Number(user.role_id), body);
  }

  @Post('answer-images')
  createAnswerImage(
    @CurrentUser() user: VerifiedJwt,
    @Body() body: unknown,
  ): Promise<W9AnswerImageRecord> {
    return this.w9.createAnswerImage(Number(user.sub), Number(user.role_id), body);
  }

  @Get('answer-images/:answerId')
  listAnswerImages(
    @CurrentUser() user: VerifiedJwt,
    @Param('answerId') answerId: string,
  ): Promise<W9AnswerImageRecord[]> {
    return this.w9.listAnswerImages(Number(user.sub), Number(user.role_id), answerId);
  }

  @Delete('answer-images/:id')
  async deleteAnswerImage(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
  ): Promise<Record<string, never>> {
    await this.w9.deleteAnswerImage(Number(user.sub), Number(user.role_id), id);
    return {};
  }

  // ---- UAS7 Scores ----

  @Get('uas7-scores/eligibility')
  checkEligibility(
    @CurrentUser() user: VerifiedJwt,
    @Query('patient_id') patientId?: string,
    @Query('record_source') recordSource?: string,
  ) {
    return this.w9.checkEligibility(Number(user.sub), Number(user.role_id), patientId, recordSource === 'clinical');
  }

  @Post('uas7-scores')
  createUas7(@CurrentUser() user: VerifiedJwt, @Body() body: unknown): Promise<W9Uas7Record> {
    return this.w9.createUas7(Number(user.sub), Number(user.role_id), body);
  }

  @Get('uas7-scores/patient/:patientId')
  listUas7ByPatient(
    @CurrentUser() user: VerifiedJwt,
    @Param('patientId') patientId: string,
  ): Promise<W9Uas7Record[]> {
    return this.w9.listUas7ByPatient(Number(user.sub), Number(user.role_id), patientId);
  }

  @Get('uas7-scores/week/:patientId')
  getUas7Week(
    @CurrentUser() user: VerifiedJwt,
    @Param('patientId') patientId: string,
    @Query('start_date') startDate?: string,
  ) {
    return this.w9.getUas7Week(Number(user.sub), Number(user.role_id), patientId, startDate);
  }
}
