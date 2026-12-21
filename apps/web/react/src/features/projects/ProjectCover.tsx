import { useState } from 'react';
import { Box, PanelsTopLeft } from 'lucide-react';
import type { Project } from '../../api/projects';

export function ProjectCover({ project }: { project: Pick<Project, 'projectName' | 'projectType' | 'coverImage'> }) {
    const [failed, setFailed] = useState('');
    return <div className="project-cover" data-type={project.projectType}>
        {project.coverImage && failed !== project.coverImage ?
            <img src={project.coverImage} alt={project.projectName + '预览'} loading="lazy"
                onError={() => setFailed(project.coverImage || '')} /> :
            <div className="project-cover-empty">
                {project.projectType === '3d' ? <Box size={36} strokeWidth={1} /> : <PanelsTopLeft size={36} strokeWidth={1} />}
                <span>{project.projectType === '3d' ? '三维场景' : '可视化页面'}</span>
            </div>}
    </div>;
}
