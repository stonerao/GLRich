import { ApiProperty } from '@nestjs/swagger';

export class ResourceResponseDto {
  @ApiProperty({ description: '资源ID', example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ description: '资源范围', example: 'project' })
  scope: string;

  @ApiProperty({ description: '项目ID', example: 'project-123' })
  projectId: string;

  @ApiProperty({ description: '资源名称', example: '建筑模型-A' })
  resourceName: string;

  @ApiProperty({ description: '资源类型', example: 'model' })
  resourceType: string;

  @ApiProperty({ description: '原始文件名', example: 'building-model.glb' })
  originalFileName: string;

  @ApiProperty({ description: '文件存储路径', example: 'public/assets/project-123/models/file.glb' })
  filePath: string;

  @ApiProperty({ description: '文件访问URL', example: '/assets/project-123/models/file.glb' })
  fileUrl: string;

  @ApiProperty({ description: '文件大小（字节）', example: 1024000 })
  fileSize: number;

  @ApiProperty({ description: '文件MIME类型', example: 'model/gltf-binary' })
  mimeType: string;

  @ApiProperty({ description: '缩略图URL', required: false })
  thumbnailUrl?: string;

  @ApiProperty({ description: '其他元数据', required: false })
  metadata?: Record<string, any>;

  @ApiProperty({ description: '上传时间', example: '2025-12-21T10:00:00Z' })
  createdAt: Date;

  @ApiProperty({ description: '更新时间', example: '2025-12-21T10:00:00Z' })
  updatedAt: Date;
}
