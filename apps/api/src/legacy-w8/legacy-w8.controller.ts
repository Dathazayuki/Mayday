import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { VerifiedJwt } from '../auth/jwt-payload.js';
import type { W8EpisodeRecord, W8LocationRecord } from './legacy-w8.repository.js';
import { LegacyW8Service } from './legacy-w8.service.js';

@ApiTags('legacy-w8')
@ApiBearerAuth()
@Controller()
export class LegacyW8Controller {
  constructor(private readonly w8: LegacyW8Service) {}

  @Post('lesion-episodes')
  createEpisode(@CurrentUser() user: VerifiedJwt, @Body() body: unknown): Promise<W8EpisodeRecord> {
    return this.w8.createEpisode(Number(user.sub), Number(user.role_id), body);
  }

  @Get('lesion-episodes/my')
  listMyEpisodes(
    @CurrentUser() user: VerifiedJwt,
    @Query('medical_record_id') medicalRecordId?: string,
    @Query('record_source') recordSource?: string,
  ): Promise<W8EpisodeRecord[]> {
    return this.w8.listMyEpisodes(Number(user.sub), Number(user.role_id), medicalRecordId, recordSource === 'clinical');
  }

  @Get('lesion-episodes/record/:recordId')
  listEpisodesByRecord(
    @CurrentUser() user: VerifiedJwt,
    @Param('recordId') recordId: string,
    @Query('record_source') recordSource?: string,
  ): Promise<W8EpisodeRecord[]> {
    return this.w8.listEpisodesByRecord(Number(user.sub), Number(user.role_id), recordId, recordSource === 'clinical');
  }

  @Get('lesion-episodes/:id')
  getEpisode(@CurrentUser() user: VerifiedJwt, @Param('id') id: string): Promise<W8EpisodeRecord> {
    return this.w8.getEpisode(Number(user.sub), Number(user.role_id), id);
  }

  @Patch('lesion-episodes/:id')
  updateEpisode(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<W8EpisodeRecord> {
    return this.w8.updateEpisode(Number(user.sub), Number(user.role_id), id, body);
  }

  @Delete('lesion-episodes/:id')
  async deleteEpisode(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
  ): Promise<Record<string, never>> {
    await this.w8.deleteEpisode(Number(user.sub), Number(user.role_id), id);
    return {};
  }

  @Post('lesion-locations')
  createLocation(@CurrentUser() user: VerifiedJwt, @Body() body: unknown): Promise<W8LocationRecord> {
    return this.w8.createLocation(Number(user.sub), Number(user.role_id), body);
  }

  @Get('lesion-locations/episode/:episodeId')
  listLocationsByEpisode(
    @CurrentUser() user: VerifiedJwt,
    @Param('episodeId') episodeId: string,
  ): Promise<W8LocationRecord[]> {
    return this.w8.listLocationsByEpisode(Number(user.sub), Number(user.role_id), episodeId);
  }

  @Patch('lesion-locations/:id')
  updateLocation(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<W8LocationRecord> {
    return this.w8.updateLocation(Number(user.sub), Number(user.role_id), id, body);
  }

  @Delete('lesion-locations/:id')
  async deleteLocation(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
  ): Promise<Record<string, never>> {
    await this.w8.deleteLocation(Number(user.sub), Number(user.role_id), id);
    return {};
  }
}
