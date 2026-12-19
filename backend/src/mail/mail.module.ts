import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { WeeklyReportService } from './weekly-report.service';

@Global()
@Module({
  providers: [MailService, WeeklyReportService],
  exports: [MailService, WeeklyReportService],
})
export class MailModule {}
