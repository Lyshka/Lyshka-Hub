import { Body, Controller, Param, Post } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import {
  ShoppingAddDto,
  ShoppingBoughtDto,
  ShoppingInitDto,
  ShoppingItemDto,
} from './shopping.dto';
import { ShoppingService } from './shopping.service';

@Controller('shopping')
export class ShoppingController {
  constructor(
    private readonly authService: AuthService,
    private readonly shoppingService: ShoppingService,
  ) {}

  private async userId(initData?: string) {
    const session = await this.authService.authenticateApp(initData ?? '', 'shopping');
    return session.user.id;
  }

  @Post('overview')
  async overview(@Body() dto: ShoppingInitDto) {
    const userId = await this.userId(dto.initData);
    return this.shoppingService.overview(userId);
  }

  @Post('items/add')
  async addItems(@Body() dto: ShoppingAddDto) {
    const userId = await this.userId(dto.initData);
    await this.shoppingService.addItems(userId, dto);
    return this.shoppingService.overview(userId);
  }

  @Post('items/:id/save')
  async saveItem(@Param('id') id: string, @Body() dto: ShoppingItemDto) {
    const userId = await this.userId(dto.initData);
    await this.shoppingService.saveItem(userId, id, dto);
    return this.shoppingService.overview(userId);
  }

  @Post('items/:id/bought')
  async setBought(@Param('id') id: string, @Body() dto: ShoppingBoughtDto) {
    const userId = await this.userId(dto.initData);
    await this.shoppingService.setBought(userId, id, dto.bought);
    return this.shoppingService.overview(userId);
  }

  @Post('items/:id/delete')
  async deleteItem(@Param('id') id: string, @Body() dto: ShoppingInitDto) {
    const userId = await this.userId(dto.initData);
    await this.shoppingService.deleteItem(userId, id);
    return this.shoppingService.overview(userId);
  }

  @Post('bought/clear')
  async clearBought(@Body() dto: ShoppingInitDto) {
    const userId = await this.userId(dto.initData);
    await this.shoppingService.clearBought(userId);
    return this.shoppingService.overview(userId);
  }
}
