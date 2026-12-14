import {
  Controller,
  Get,
  Body,
  Patch,
  Param,
  UseGuards,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { InventoryService } from './inventory.service';

import { RolesGuard } from 'src/users/guards/roles.guard';
import { Role } from 'src/users/enums/Role.enum';
import { Roles } from 'src/users/decorators/role.decorator';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { CurrentUser } from 'src/users/decorators/current-user.decorator';
import { AdjustThresholdDto } from './dto/adjust-thresold.dto';
import { GetHistoryDto } from './dto/get-history-dto';
import { SessionGuard } from 'src/auth/guard/session.guard';
import type { AuthUser } from 'src/auth/types/auth.types';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch('adjust-stock/:productId')
  adjustStock(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() adjustStockDto: AdjustStockDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.inventoryService.setStock(productId, adjustStockDto, user.id);
  }

  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch('adjust-threshold/:productId')
  adjustThreshold(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() adjustThresholdDto: AdjustThresholdDto,
  ) {
    return this.inventoryService.updateThreshold(
      productId,
      adjustThresholdDto.newThreshold,
    );
  }
  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get('history')
  getAllHistory(@Query() dto: GetHistoryDto) {
    return this.inventoryService.getHistory(dto);
  }

  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get('history/:productId')
  getProductHistory(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Query() dto: GetHistoryDto,
  ) {
    return this.inventoryService.getHistory(dto, productId);
  }
}
