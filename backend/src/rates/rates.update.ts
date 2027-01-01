import { Action, Ctx, Update } from 'nestjs-telegraf';
import { Context } from 'telegraf';
import { RATE_WATCH_KEY } from './rates.dto';
import { RatesService } from './rates.service';

@Update()
export class RatesUpdate {
  constructor(private readonly ratesService: RatesService) {}

  @Action(/^rates:seen:(.+)$/)
  async onSeen(@Ctx() ctx: Context & { match?: RegExpExecArray }) {
    const userId = ctx.from?.id;

    if (!userId || ctx.match?.[1] !== RATE_WATCH_KEY) {
      return;
    }

    await this.ratesService.muteWatchForToday(userId);

    try {
      await ctx.answerCbQuery('Ок, сегодня больше не напомню');
    } catch {
      //
    }

    try {
      await ctx.editMessageReplyMarkup(undefined);
    } catch {
      //
    }
  }
}
