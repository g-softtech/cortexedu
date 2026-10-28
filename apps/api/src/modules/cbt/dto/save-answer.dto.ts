import { IsString, IsNotEmpty, IsInt, Min, IsDefined } from "class-validator";

export class SaveAnswerDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  questionId!: string;

  @IsDefined()
  answerPayload!: any;

  @IsInt()
  @Min(1)
  expectedVersion!: number;
}
