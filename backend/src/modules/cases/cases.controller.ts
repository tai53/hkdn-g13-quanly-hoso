import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiParam, ApiTags } from '@nestjs/swagger';
import { CreateCaseDto } from './dto/create-case.dto';
import { CasesService } from './cases.service';

@ApiTags('cases')
@Controller('cases')
export class CasesController {
  constructor(private readonly casesService: CasesService) {}

  // GET /api/cases
  @Get()
  findAll() {
    return this.casesService.findAll();
  }

  // GET /api/cases/:id (nhận UUID hoặc mã hồ sơ HS-2026-0001)
  @Get(':id')
  @ApiParam({
    name: 'id',
    example: '44444444-4444-4444-4444-444444444401',
    description: 'UUID hoặc mã hồ sơ (code)',
  })
  findOne(@Param('id') id: string) {
    return this.casesService.findOne(id);
  }

  // POST /api/cases
  @Post()
  create(@Body() dto: CreateCaseDto) {
    return this.casesService.create(dto);
  }
}
