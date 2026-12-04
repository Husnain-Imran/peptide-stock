import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ProductTypesService } from './product-types.service';
import { CreateProductTypeDto } from './dto/create-product-type.dto';
import { UpdateProductTypeDto } from './dto/update-product-type.dto';
import { searchProductTypeDto } from './dto/search-product-type.dto';
import { Roles } from 'src/users/decorators/role.decorator';
import { Role } from 'src/users/enums/Role.enum';
import { RolesGuard } from 'src/users/guards/roles.guard';
import { SessionGuard } from 'src/auth/guard/session.guard';

@Controller('product-types')
export class ProductTypesController {
  constructor(private readonly productTypesService: ProductTypesService) {}

  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post()
  create(@Body() createProductTypeDto: CreateProductTypeDto) {
    return this.productTypesService.create(createProductTypeDto);
  }

  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get()
  findAll(@Query() searchProductDto: searchProductTypeDto) {
    return this.productTypesService.findAll(searchProductDto);
  }

  // @UseGuards(JwtAuthGuard, RolesGuard)
  // @Roles(Role.ADMIN)
  // @Get(':id')
  // findOne(@Param('id') id: string) {
  //   return this.productTypesService.findOne(+id);
  // }
  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateProductTypeDto: UpdateProductTypeDto,
  ) {
    return this.productTypesService.update(id, updateProductTypeDto);
  }
  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.productTypesService.remove(id);
  }
}
