import { Body, Controller, Param, Post } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { DebtEntryDto, DebtPersonDto, DebtsInitDto } from './debts.dto';
import { DebtsService } from './debts.service';

@Controller('debts')
export class DebtsController {
  constructor(
    private readonly authService: AuthService,
    private readonly debtsService: DebtsService,
  ) {}

  private async userId(initData?: string) {
    const session = await this.authService.authenticateApp(
      initData ?? '',
      'debts',
    );
    return session.user.id;
  }

  @Post('overview')
  async overview(@Body() dto: DebtsInitDto) {
    const userId = await this.userId(dto.initData);
    return this.debtsService.overview(userId);
  }

  @Post('entries/add')
  async addEntry(@Body() dto: DebtEntryDto) {
    const userId = await this.userId(dto.initData);
    await this.debtsService.addEntry(userId, dto);
    return this.debtsService.overview(userId);
  }

  @Post('entries/:id/delete')
  async deleteEntry(@Param('id') id: string, @Body() dto: DebtsInitDto) {
    const userId = await this.userId(dto.initData);
    await this.debtsService.deleteEntry(userId, id);
    return this.debtsService.overview(userId);
  }

  @Post('people/:id/save')
  async savePerson(@Param('id') id: string, @Body() dto: DebtPersonDto) {
    const userId = await this.userId(dto.initData);
    await this.debtsService.savePerson(userId, id, dto);
    return this.debtsService.overview(userId);
  }

  @Post('people/:id/settle')
  async settle(@Param('id') id: string, @Body() dto: DebtsInitDto) {
    const userId = await this.userId(dto.initData);
    await this.debtsService.settle(userId, id);
    return this.debtsService.overview(userId);
  }

  @Post('people/:id/delete')
  async deletePerson(@Param('id') id: string, @Body() dto: DebtsInitDto) {
    const userId = await this.userId(dto.initData);
    await this.debtsService.deletePerson(userId, id);
    return this.debtsService.overview(userId);
  }
}
