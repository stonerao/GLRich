export class QueryOperationLogDto {
  pageNum?: number;
  pageSize?: number;
  keyword?: string;
  username?: string;
  module?: string;
  action?: string;
  success?: string | number;
  startTime?: string;
  endTime?: string;
}
