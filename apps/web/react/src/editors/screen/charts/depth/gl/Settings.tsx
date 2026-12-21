import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { glBasicFields, glSeriesFields } from './fields';
import { readGLConfig, type GLRoot } from './model';

export function GLBasic({ root, option, edit }: { root: GLRoot; option: DataRecord; edit: EditOption }) {
    const config = readGLConfig(root, option), view = { ...option, [root]: config }, fields = glBasicFields(root);
    const title = record(config.title), control = record(config.viewControl), post = record(config.postEffect);
    return <div role="group" aria-label={root + ' 基础配置'}>
        <details className="screen-depth-subgroup" open><summary>标题</summary><ChartFields option={view} edit={edit} prefix={[root, 'title']} fields={fields.title.slice(0, 1)} />
            {Boolean(title.show) && <ChartFields option={view} edit={edit} prefix={[root, 'title']} fields={fields.title.slice(1)} />}
        </details>
        <details className="screen-depth-subgroup" open><summary>视角控制</summary>
            <ChartFields option={view} edit={edit} prefix={[root, 'viewControl']} fields={fields.viewControl.filter(field => field.path !== 'autoRotateSpeed' || Boolean(control.autoRotate))} />
        </details>
        <details className="screen-depth-subgroup"><summary>光照效果</summary><ChartFields option={view} edit={edit} prefix={[root, 'light']} fields={fields.light} /></details>
        <details className="screen-depth-subgroup"><summary>后处理效果</summary><ChartFields option={view} edit={edit} prefix={[root, 'postEffect']} fields={fields.postEffect.slice(0, 1)} />
            {Boolean(post.enable) && <ChartFields option={view} edit={edit} prefix={[root, 'postEffect']} fields={fields.postEffect.slice(1)} />}
        </details>
    </div>;
}
export function GLSeries({ root, option, edit }: { root: GLRoot; option: DataRecord; edit: EditOption }) {
    const config = readGLConfig(root, option), view = { ...option, [root]: config }, style = record(config.surfaceStyle), interpolation = record(config.interpolation);
    return <div role="group" aria-label={root + ' 度量配置'}>
        {root === 'bar3D' ? <ChartSection title="柱体样式"><ChartFields option={view} edit={edit} prefix={[root, 'barStyle']} fields={glSeriesFields.barStyle} /></ChartSection> : <>
            <ChartSection title="曲面样式"><ChartFields option={view} edit={edit} prefix={[root, 'surfaceStyle']} fields={glSeriesFields.surfaceStyle.filter(field => !['wireframeColor', 'wireframeWidth'].includes(field.path) || Boolean(style.wireframe))} /></ChartSection>
            <ChartSection title="数据插值"><ChartFields option={view} edit={edit} prefix={[root, 'interpolation']} fields={glSeriesFields.interpolation.filter(field => field.path !== 'resolution' || Boolean(interpolation.enable))} /></ChartSection>
        </>}
        <ChartSection title="颜色映射"><ChartFields option={option} edit={edit} prefix={['visualMap']} fields={glSeriesFields.visualMap} /></ChartSection>
    </div>;
}
