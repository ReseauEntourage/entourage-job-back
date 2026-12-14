import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class UpdateZoneReferentDto {
  @ApiProperty()
  @IsUUID(4)
  userId: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @IsEmail()
  contactEmail: string;
}
