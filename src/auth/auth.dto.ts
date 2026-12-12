import { IsOptional, IsString, MaxLength } from 'class-validator';
import { keysMatch } from '../common/dto';
import type { ChangePasswordInput, ProfileInput } from '../domain/inputs';

export class LoginDto {
  @IsString()
  @MaxLength(64)
  login: string;

  @IsString()
  @MaxLength(200)
  password: string;
}

export class ProfileDto {
  @IsString()
  @MaxLength(200)
  fullName: string;

  @IsString()
  @MaxLength(60)
  phone: string;

  /** rasm (data URL) — bo'lmasa olib tashlanadi */
  @IsOptional()
  @IsString()
  @MaxLength(3_000_000)
  photo?: string;
}
keysMatch<ProfileDto, ProfileInput>(true);

export class ChangePasswordDto {
  @IsString()
  @MaxLength(200)
  current: string;

  @IsString()
  @MaxLength(200)
  next: string;
}
keysMatch<ChangePasswordDto, ChangePasswordInput>(true);
