/**
 * SchoolOS v2 — Website Enquiry DTOs
 */

import {
  IsString,
  IsEmail,
  IsOptional,
  IsInt,
  IsEnum,
  MaxLength,
  MinLength,
  Min,
  Max,
} from "class-validator";

export enum WebsiteEnquiryTypeDto {
  ADMISSIONS = "ADMISSIONS",
  GENERAL = "GENERAL",
  TOUR = "TOUR",
}

export enum WebsiteEnquiryStatusDto {
  NEW = "NEW",
  CONTACTED = "CONTACTED",
  SCHEDULED_TOUR = "SCHEDULED_TOUR",
  CONVERTED = "CONVERTED",
  ARCHIVED = "ARCHIVED",
}

export class SubmitEnquiryDto {
  @IsString()
  siteId!: string;

  @IsOptional()
  @IsEnum(WebsiteEnquiryTypeDto)
  enquiryType?: WebsiteEnquiryTypeDto;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  senderName!: string;

  @IsEmail()
  @MaxLength(150)
  senderEmail!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  senderPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  childName?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(25)
  childAge?: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  targetGrade?: string;

  @IsString()
  @MinLength(5)
  @MaxLength(3000)
  message!: string;

  /**
   * Anti-Bot Honeypot Field:
   * Must be left empty by legitimate human clients.
   * If populated, backend silently drops submission without DB persistence.
   */
  @IsOptional()
  @IsString()
  website_hp?: string;

  /**
   * Optional Cloudflare Turnstile token
   */
  @IsOptional()
  @IsString()
  turnstileToken?: string;
}

export class LinkExistingAdmissionDto {
  @IsString()
  studentId!: string;

  @IsString()
  enrollmentId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  adminNotes?: string;
}

export class TriageEnquiryDto {
  @IsEnum(WebsiteEnquiryStatusDto)
  status!: WebsiteEnquiryStatusDto;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  adminNotes?: string;
}
