import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { FcmTokenData, NotificationData } from '@drmayday/shared';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { VerifiedJwt } from '../auth/jwt-payload.js';
import type { Paginated } from '../common/paginated.js';
import { ResponseCode } from '../common/response-code.decorator.js';
import { NotificationsService } from './notifications.service.js';

/** SLIDE10: token01, notif01, notif02, notif04. Hỗ trợ cả đường dẫn Sheet và Slide. */
@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Post('register_token')
  @ResponseCode('1001')
  registerTokenSheet(
    @CurrentUser() user: VerifiedJwt,
    @Body() body: unknown,
  ): Promise<FcmTokenData> {
    return this.notifications.registerToken(Number(user.sub), body);
  }

  @Post()
  @ResponseCode('1001')
  registerTokenSlide(
    @CurrentUser() user: VerifiedJwt,
    @Body() body: unknown,
  ): Promise<FcmTokenData> {
    return this.notifications.registerToken(Number(user.sub), body);
  }

  @Get()
  list(
    @CurrentUser() user: VerifiedJwt,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ): Promise<Paginated<NotificationData>> {
    return this.notifications.list(Number(user.sub), page, limit);
  }

  @Put(':id/read')
  markReadSlide(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
  ): Promise<NotificationData> {
    return this.notifications.markRead(Number(user.sub), id);
  }

  @Put(':id')
  markReadSheet(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
  ): Promise<NotificationData> {
    return this.notifications.markRead(Number(user.sub), id);
  }

  @Delete(':id')
  async remove(
    @CurrentUser() user: VerifiedJwt,
    @Param('id') id: string,
  ): Promise<Record<string, never>> {
    await this.notifications.remove(Number(user.sub), id);
    return {};
  }
}
