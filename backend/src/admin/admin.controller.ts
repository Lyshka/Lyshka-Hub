import { Body, Controller, Post } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { AppsService } from '../apps/apps.service';
import { BotService } from '../bot/bot.service';
import {
  AdminAvatarsDto,
  AdminInitDto,
  AdminSearchDto,
  SetGrantDto,
} from './admin.dto';

@Controller('admin')
export class AdminController {
  constructor(
    private readonly authService: AuthService,
    private readonly appsService: AppsService,
    private readonly botService: BotService,
  ) {}

  private async adminId(initData?: string) {
    const session = await this.authService.authenticate(initData ?? '');
    this.appsService.assertAdmin(session.user.id);
    return session.user.id;
  }

  @Post('overview')
  async overview(@Body() dto: AdminInitDto) {
    await this.adminId(dto.initData);
    const [apps, users] = await Promise.all([
      this.appsService.listAllApps(),
      this.appsService.listUsersWithGrants(true),
    ]);
    return { apps, users };
  }

  @Post('search')
  async search(@Body() dto: AdminSearchDto) {
    await this.adminId(dto.initData);
    const users = await this.appsService.searchUsers(dto.query);
    return { users };
  }

  @Post('avatars')
  async avatars(@Body() dto: AdminAvatarsDto) {
    await this.adminId(dto.initData);
    const ids = [...new Set(dto.userIds)].slice(0, 50);
    const entries = await Promise.all(
      ids.map(async (id) => [id, await this.botService.getAvatarDataUrl(id)] as const),
    );
    return { avatars: Object.fromEntries(entries) as Record<number, string | null> };
  }

  @Post('grants')
  async setGrant(@Body() dto: SetGrantDto) {
    await this.adminId(dto.initData);
    await this.appsService.setGrant(dto.userId, dto.appSlug, dto.enabled);
    const [apps, users] = await Promise.all([
      this.appsService.listAllApps(),
      this.appsService.listUsersWithGrants(true),
    ]);
    return { apps, users };
  }
}
