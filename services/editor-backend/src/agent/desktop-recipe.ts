const recipe = ['horizontal-tank', 'vertical-tank', 'assembly'] as const;
const finish = ['steel', 'blue', 'green', 'orange', 'white', 'graphite'] as const;
const supports = ['none', 'standard', 'wide', 'narrow'] as const;
const shape = ['box', 'cylinder', 'sphere', 'cone'] as const;
const size = ['body', 'long', 'flat', 'post', 'small', 'cap'] as const;
const mount = ['floor', 'top', 'left', 'right', 'front', 'back', 'below'] as const;
const repeat = ['single', 'pair', 'corners'] as const;
const one = (list: readonly string[], value: unknown): value is string => typeof value === 'string' && list.includes(value);
const label = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 60;
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {};

const toolName = 'build_blender_model';
const enumeration = (values: readonly string[]) => ({ type: 'string', enum: values });
const partFields = { name: { type: 'string' }, shape: enumeration(shape), size: enumeration(size), mount: enumeration(mount),
  parent: { type: 'string' }, repeat: enumeration(repeat), finish: enumeration(finish) };
const fields = { name: { type: 'string' }, recipe: enumeration(recipe), finish: enumeration(finish), supports: enumeration(supports), nozzle: { type: 'boolean' },
  parts: { type: 'array', items: { type: 'object', properties: partFields, required: Object.keys(partFields), additionalProperties: false } } };
export const buildTool = { name: toolName, description: '在本次专属 Blender 副本中生成所描述的网格并导出预览和 GLB。',
  parameters: { type: 'object', properties: fields, required: Object.keys(fields), additionalProperties: false } };

export function modelingInstructions(guidance: string[]) {
  return [
    '你为 GLRich 的本机 Blender 规划可编辑几何。能够建模时调用一次 build_blender_model，工具参数只包含语义配方。不要生成代码、路径、ID、坐标或数值。收到成功的导出回执后用一句话说明模型可预览并结束。',
    '输出 {name,recipe,finish,supports,nozzle,parts}。recipe 选 ' + recipe.join('/') + '，finish 选 ' + finish.join('/') + '。储罐使用封头壳体，supports 选 ' + supports.join('/') + '，nozzle 是布尔值，parts 为 []。',
    '其它对象用 assembly。parts 是按建造顺序排列的零件 {name,shape,size,mount,parent,repeat,finish}。name 是唯一语义名称，parent 是前面某个零件的名称，首件 parent 为空字符串且 mount=floor。shape 选 ' + shape.join('/') + '，size 选 ' + size.join('/') + '，mount 选 ' + mount.join('/') + '，repeat 选 ' + repeat.join('/') + '。最多 32 个零件。保留物体的轮廓、比例与接触关系。',
    '细化时继承上一版本的完整配方，仅改变用户点名的特征。无法表达或目标有歧义时返回 {"question":"一个具体的澄清问题"}。技能作为建模参考，输出契约始终优先。',
    ...guidance,
  ].join('\n');
}

export function validatePlan(plan: Record<string, unknown>) {
  if (!label(plan.name) || !one(recipe, plan.recipe) || !one(finish, plan.finish) ||
      !one(supports, plan.supports) || typeof plan.nozzle !== 'boolean' || !Array.isArray(plan.parts) ||
      plan.parts.length > 32 || (plan.recipe === 'assembly') !== Boolean(plan.parts.length)) throw new Error('建模配方中的形体或材质无效');
  const names = new Set<string>();
  const parts = plan.parts.map((value: unknown) => {
    const part = record(value);
    if (!label(part.name) || names.has(part.name) || !one(shape, part.shape) || !one(size, part.size) ||
        !one(mount, part.mount) || !one(repeat, part.repeat) || !one(finish, part.finish) ||
        (names.size ? typeof part.parent !== 'string' || !names.has(part.parent) : part.parent !== '' || part.mount !== 'floor')) {
      throw new Error('模型返回的零件装配关系无效，请重试');
    }
    names.add(part.name);
    return { name: part.name, shape: part.shape, size: part.size, mount: part.mount, parent: part.parent, repeat: part.repeat, finish: part.finish };
  });
  return { name: plan.name, recipe: plan.recipe, finish: plan.finish, supports: plan.supports, nozzle: plan.nozzle, parts };
}
