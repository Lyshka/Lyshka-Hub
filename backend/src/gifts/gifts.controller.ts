import { Body, Controller, Param, Post } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import {
  GiftIdeaDto,
  GiftPersonDto,
  GiftsInitDto,
  GiftStatusDto,
} from './gifts.dto';
import { GiftsService } from './gifts.service';

@Controller('gifts')
export class GiftsController {
  constructor(
    private readonly authService: AuthService,
    private readonly giftsService: GiftsService,
  ) {}

  private async userId(initData?: string) {
    const session = await this.authService.authenticateApp(
      initData ?? '',
      'gifts',
    );
    return session.user.id;
  }

  @Post('overview')
  async overview(@Body() dto: GiftsInitDto) {
    const userId = await this.userId(dto.initData);
    return this.giftsService.overview(userId, dto.ownerId);
  }

  @Post('people/save')
  async savePerson(@Body() dto: GiftPersonDto) {
    const userId = await this.userId(dto.initData);
    await this.giftsService.savePerson(userId, dto);
    return this.giftsService.overview(userId);
  }

  @Post('people/:id/delete')
  async deletePerson(@Param('id') id: string, @Body() dto: GiftsInitDto) {
    const userId = await this.userId(dto.initData);
    await this.giftsService.deletePerson(userId, id);
    return this.giftsService.overview(userId);
  }

  @Post('people/:id/gifted')
  async markGifted(@Param('id') id: string, @Body() dto: GiftsInitDto) {
    const userId = await this.userId(dto.initData);
    await this.giftsService.markGifted(userId, id);
    return this.giftsService.overview(userId);
  }

  @Post('ideas/save')
  async saveIdea(@Body() dto: GiftIdeaDto) {
    const userId = await this.userId(dto.initData);
    await this.giftsService.saveIdea(userId, dto);
    return this.giftsService.overview(userId);
  }

  @Post('ideas/:id/status')
  async setStatus(@Param('id') id: string, @Body() dto: GiftStatusDto) {
    const userId = await this.userId(dto.initData);
    await this.giftsService.setIdeaStatus(userId, id, dto.status);
    return this.giftsService.overview(userId);
  }

  @Post('ideas/:id/delete')
  async deleteIdea(@Param('id') id: string, @Body() dto: GiftsInitDto) {
    const userId = await this.userId(dto.initData);
    await this.giftsService.deleteIdea(userId, id);
    return this.giftsService.overview(userId);
  }
}
