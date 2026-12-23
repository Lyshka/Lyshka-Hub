import { Body, Controller, Post } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import {
  Cs2AgentKeyDto,
  Cs2AgentSubmitDto,
  Cs2ConnectorSubmitDto,
  GamesInitDto,
  GamesLinkDto,
  GamesProfileDto,
  GamesUpdateProfileDto,
  GamesWeeklyDropDto,
} from './games.dto';
import { Cs2AgentService } from './games.cs2agent.service';
import { LeetifyService } from './games.leetify.service';
import { GamesService } from './games.service';
import { sleep } from './games.steam';

@Controller('games')
export class GamesController {
  constructor(
    private readonly authService: AuthService,
    private readonly gamesService: GamesService,
    private readonly cs2AgentService: Cs2AgentService,
    private readonly leetifyService: LeetifyService,
  ) {}

  @Post('overview')
  async overview(@Body() dto: GamesInitDto) {
    const session = await this.authService.authenticateApp(
      dto.initData ?? '',
      'games',
    );
    return this.gamesService.overview(session.user.id);
  }

  @Post('link')
  async link(@Body() dto: GamesLinkDto) {
    const session = await this.authService.authenticateApp(
      dto.initData ?? '',
      'games',
    );
    await this.gamesService.linkProfile(session.user.id, dto.steamInput, {
      accountEmail: dto.accountEmail,
      accountLogin: dto.accountLogin,
    });
    // Рейтинг ждём недолго: если Leetify медлит, он появится позже.
    await Promise.race([
      this.leetifyService.sync(session.user.id),
      sleep(8_000),
    ]);
    return this.gamesService.overview(session.user.id);
  }

  @Post('update')
  async update(@Body() dto: GamesUpdateProfileDto) {
    const session = await this.authService.authenticateApp(
      dto.initData ?? '',
      'games',
    );
    return this.gamesService.updateProfile(session.user.id, dto.profileId, {
      accountEmail: dto.accountEmail,
      accountLogin: dto.accountLogin,
    });
  }

  @Post('cs2-agent/key')
  async cs2AgentKey(@Body() dto: GamesInitDto) {
    const session = await this.authService.authenticateApp(
      dto.initData ?? '',
      'games',
    );
    return this.cs2AgentService.issueKey(session.user.id);
  }

  @Post('cs2-agent/status')
  async cs2AgentStatus(@Body() dto: GamesInitDto) {
    const session = await this.authService.authenticateApp(
      dto.initData ?? '',
      'games',
    );
    return this.cs2AgentService.status(session.user.id);
  }

  // Два запроса ниже присылает домашний ПК: вместо initData у него ключ.
  @Post('cs2-agent/profiles')
  async cs2AgentProfiles(@Body() dto: Cs2AgentKeyDto) {
    return this.cs2AgentService.profiles(dto.key);
  }

  @Post('cs2-agent/submit')
  async cs2AgentSubmit(@Body() dto: Cs2AgentSubmitDto) {
    return this.cs2AgentService.submit(dto);
  }

  @Post('cs2-local/start')
  async startCs2LocalUpdate(@Body() dto: GamesProfileDto) {
    const session = await this.authService.authenticateApp(
      dto.initData ?? '',
      'games',
    );
    return this.gamesService.startCs2LocalUpdate(session.user.id, dto.profileId);
  }

  @Post('cs2-local/status')
  async cs2LocalUpdateStatus(@Body() dto: GamesProfileDto) {
    const session = await this.authService.authenticateApp(
      dto.initData ?? '',
      'games',
    );
    return this.gamesService.cs2LocalUpdateStatus(session.user.id, dto.profileId);
  }

  @Post('cs2-local/submit')
  async submitCs2LocalUpdate(@Body() dto: Cs2ConnectorSubmitDto) {
    return this.gamesService.submitCs2LocalUpdate(dto);
  }

  @Post('weekly-drop')
  async weeklyDrop(@Body() dto: GamesWeeklyDropDto) {
    const session = await this.authService.authenticateApp(
      dto.initData ?? '',
      'games',
    );
    return this.gamesService.setWeeklyDrop(
      session.user.id,
      dto.profileId,
      dto.done,
    );
  }

  @Post('select')
  async select(@Body() dto: GamesProfileDto) {
    const session = await this.authService.authenticateApp(
      dto.initData ?? '',
      'games',
    );
    return this.gamesService.selectProfile(session.user.id, dto.profileId);
  }

  @Post('delete')
  async remove(@Body() dto: GamesProfileDto) {
    const session = await this.authService.authenticateApp(
      dto.initData ?? '',
      'games',
    );
    return this.gamesService.deleteProfile(session.user.id, dto.profileId);
  }

  @Post('sync')
  async sync(@Body() dto: GamesInitDto) {
    const session = await this.authService.authenticateApp(
      dto.initData ?? '',
      'games',
    );
    return this.gamesService.startSyncAll(
      session.user.id,
      session.isAdmin,
      () => this.leetifyService.sync(session.user.id),
    );
  }

  @Post('sync-status')
  async syncStatus(@Body() dto: GamesInitDto) {
    const session = await this.authService.authenticateApp(
      dto.initData ?? '',
      'games',
    );
    return this.gamesService.syncStatus(session.user.id);
  }

  @Post('inventory')
  async inventory(@Body() dto: GamesInitDto) {
    const session = await this.authService.authenticateApp(
      dto.initData ?? '',
      'games',
    );
    return this.gamesService.getInventory(session.user.id);
  }
}
