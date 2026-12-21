import { Body, Controller, Delete, Param, Post, Put } from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators';
import type { Staff } from '../domain/types';
import { IdPipe } from './dto/common.dto';
import { EquipmentDto, ExpenseDto, StockItemDto, StockReceiptDto, StockWriteOffDto } from './dto/stock.dto';
import { StockService } from './stock.service';

/** Sklad: apparatlar, materiallar, kirim va hisobdan chiqarish (admin va katta hamshira; kim qilgani — tokendan). */
@Roles('admin', 'head_nurse')
@Controller('stock')
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Put('equipment/:id')
  saveEquipment(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: EquipmentDto) {
    return this.stock.saveEquipment(me, id, dto);
  }

  @Delete('equipment/:id')
  removeEquipment(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string) {
    return this.stock.removeEquipment(me, id);
  }

  @Put('items/:id')
  saveItem(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: StockItemDto) {
    return this.stock.saveItem(me, id, dto);
  }

  @Delete('items/:id')
  removeItem(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string) {
    return this.stock.removeItem(me, id);
  }

  @Post('receipts')
  receive(@CurrentUser() me: Staff, @Body() dto: StockReceiptDto) {
    return this.stock.receive(me, dto);
  }

  @Post('write-offs')
  writeOff(@CurrentUser() me: Staff, @Body() dto: StockWriteOffDto) {
    return this.stock.writeOff(me, dto);
  }

  @Delete('moves/:id')
  removeMove(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string) {
    return this.stock.removeMove(me, id);
  }
}

/** Xarajatlar jurnali (faqat admin). */
@Roles('admin')
@Controller('expenses')
export class ExpenseController {
  constructor(private readonly stock: StockService) {}

  @Put(':id')
  save(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: ExpenseDto) {
    return this.stock.saveExpense(me, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string) {
    return this.stock.removeExpense(me, id);
  }
}
