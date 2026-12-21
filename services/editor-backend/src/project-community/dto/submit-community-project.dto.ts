export class SubmitCommunityProjectDto {
  projectId: string;
  expectedReleaseId?: string;
  title?: string;
  description?: string;
  coverImage?: string;
  category?: string;
  tags?: string[];
}
