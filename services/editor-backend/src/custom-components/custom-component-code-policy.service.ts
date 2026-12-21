import { BadRequestException, Injectable } from '@nestjs/common';
import { Script } from 'node:vm';
import { transform, type Options } from 'sucrase';
import { accessesParentContext, inspectReactModule } from './script-references';

export interface CustomComponentSource {
  template: string;
  script: string;
  style: string;
  manifest: Record<string, unknown>;
}

type CustomComponentCodePolicyOptions = { reactMigration?: boolean; requireReactExport?: boolean };

export interface CustomComponentCodeAnalysis {
  safe: boolean;
  errors: string[];
  warnings: string[];
  metrics: {
    templateBytes: number;
    scriptBytes: number;
    styleBytes: number;
    manifestBytes: number;
    totalBytes: number;
  };
}

const TEMPLATE_LIMIT = 8 * 1024;
const SCRIPT_LIMIT = 12 * 1024;
const STYLE_LIMIT = 6 * 1024;
const MANIFEST_LIMIT = 5 * 1024;
const TOTAL_LIMIT = 24 * 1024;
const REACT_TRANSFORM: Options = {
  transforms: ['typescript', 'jsx'],
  jsxRuntime: 'classic',
  production: true,
  keepUnusedImports: true,
};

@Injectable()
export class CustomComponentCodePolicyService {
  analyze(source: CustomComponentSource, options?: CustomComponentCodePolicyOptions): CustomComponentCodeAnalysis {
    const template = String(source.template || '');
    const script = String(source.script || '');
    const style = String(source.style || '');
    const manifestJson = JSON.stringify(source.manifest || {});
    const metrics = {
      templateBytes: Buffer.byteLength(template, 'utf8'),
      scriptBytes: Buffer.byteLength(script, 'utf8'),
      styleBytes: Buffer.byteLength(style, 'utf8'),
      manifestBytes: Buffer.byteLength(manifestJson, 'utf8'),
      totalBytes: Buffer.byteLength(
        `${template}\n${script}\n${style}\n${manifestJson}`,
        'utf8',
      ),
    };
    const errors: string[] = [];
    const warnings: string[] = [];

    this.checkLimit(errors, 'template', metrics.templateBytes, TEMPLATE_LIMIT);
    this.checkLimit(errors, 'script', metrics.scriptBytes, SCRIPT_LIMIT);
    this.checkLimit(errors, 'style', metrics.styleBytes, STYLE_LIMIT);
    this.checkLimit(errors, 'manifest', metrics.manifestBytes, MANIFEST_LIMIT);
    this.checkLimit(errors, 'total', metrics.totalBytes, TOTAL_LIMIT);
    if (options?.reactMigration && source.manifest?.framework !== 'react') {
      errors.push('迁移草稿须声明 React 框架');
    }
    this.scanTemplate(template, errors);
    this.scanScript(
      script,
      errors,
      warnings,
      source.manifest?.framework === 'react',
      options?.reactMigration === true || options?.requireReactExport === true,
    );
    this.scanStyle(style, errors);
    this.scanManifest(source.manifest, errors);

    return { safe: errors.length === 0, errors, warnings, metrics };
  }

  assertSafe(source: CustomComponentSource, options?: CustomComponentCodePolicyOptions): CustomComponentCodeAnalysis {
    const analysis = this.analyze(source, options);
    if (!analysis.safe) {
      throw new BadRequestException(
        `CUSTOM_COMPONENT_CODE_UNSAFE: ${analysis.errors.slice(0, 8).join('; ')}`,
      );
    }
    return analysis;
  }

  private scanTemplate(template: string, errors: string[]) {
    const rules: Array<[RegExp, string]> = [
      [
        /<\s*(?:script|iframe|object|embed|link|meta|base|form)\b/i,
        'template contains a forbidden active element',
      ],
      [/\son[a-z]+\s*=/i, 'template contains an inline event handler'],
      [/\bv-html\s*=/i, 'template uses v-html'],
      [
        /(?:javascript|data|vbscript)\s*:/i,
        'template contains an unsafe URL scheme',
      ],
      [
        /\b(?:src|href|action|formaction)\s*=\s*["']?\s*(?:https?:)?\/\//i,
        'template contains an external URL',
      ],
      [
        /\s(?::|v-bind:)?(?:src|href|action|formaction)\s*=/i,
        'template contains a resource or navigation binding',
      ],
    ];
    this.applyRules(template, rules, errors);
  }

  private scanScript(
    script: string,
    errors: string[],
    warnings: string[],
    react: boolean,
    requireReactExport: boolean,
  ) {
    const rules: Array<[RegExp, string]> = [
      [/\b(?:eval|Function)\s*\(/, 'script uses dynamic code execution'],
      [/\bnew\s+Function\b/, 'script uses dynamic code execution'],
      [
        /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|Worker|SharedWorker|importScripts)\b/,
        'script uses a network or worker API',
      ],
      [
        /\bnavigator\s*\.\s*(?:sendBeacon|serviceWorker)\b/,
        'script uses a network or service worker API',
      ],
      [
        /\b(?:navigator|BroadcastChannel|Notification)\b/,
        'script uses a restricted browser API',
      ],
      [
        /\b(?:localStorage|sessionStorage|indexedDB|caches)\b/,
        'script uses persistent browser storage',
      ],
      [/\bdocument\b/, 'script accesses document directly'],
      [
        /\b(?:globalThis|process|require|module)\b/,
        'script accesses an unsupported global or module loader',
      ],
      [
        /\b(?:location|history)\b/,
        'script attempts navigation or history access',
      ],
      [/\bWebAssembly\b/, 'script uses WebAssembly'],
      [/\bimport\s*\(/, 'script uses dynamic import'],
      [
        /(?:__proto__|prototype\s*\[|constructor\s*\[)/,
        'script attempts prototype mutation',
      ],
      [
        /\bwhile\s*\(\s*(?:true|1)\s*\)/,
        'script contains an obvious infinite loop',
      ],
      [/\bfor\s*\(\s*;\s*;\s*\)/, 'script contains an obvious infinite loop'],
    ];
    if (!react)
      rules.push(
        [/\bimport\s+[^(']/, 'script contains an import statement'],
        [/\bexport\s+(?!default\b)/, 'script contains an unsupported export'],
      );
    this.applyRules(script, rules, errors);
    if (!react && !/\bexport\s+default\b/.test(script)) {
      warnings.push(
        'Script does not use export default; runtime compatibility requires manual review.',
      );
    }
    if (react && !errors.length) {
      const normalized = script
        .replace(/^\s*<script\b[^>]*>/i, '')
        .replace(/<\/script>\s*$/i, '')
        .trim();
      try {
        const javascript = transform(normalized, REACT_TRANSFORM).code;
        const { unsupported, hasDefault, dynamic, expression, invalidDefault } =
          inspectReactModule(javascript);
        if (unsupported.length)
          errors.push(
            `script imports unsupported modules: ${unsupported.join(', ')}`,
          );
        if (dynamic) errors.push('script uses dynamic import');
        if (accessesParentContext(javascript))
          errors.push('script accesses a parent browsing context');
        if (requireReactExport && (!hasDefault || invalidDefault)) {
          errors.push('草稿须默认导出 React 组件');
        }
        if (!hasDefault)
          warnings.push(
            'Script does not use export default; runtime compatibility requires manual review.',
          );
        if (!errors.length) {
          if (!hasDefault && !expression && normalized)
            throw new Error('React script must export a default component');
          const output = hasDefault
            ? transform(normalized, {
                ...REACT_TRANSFORM,
                transforms: [...REACT_TRANSFORM.transforms, 'imports'],
              }).code
            : expression
              ? `return (${expression});`
              : 'return null;';
          new Script(
            `(function(React, ctx, echarts, exports, require) {\n${output}\n})`,
            { filename: 'agent-custom-component.js' },
          );
        }
      } catch (error) {
        errors.push(
          `script syntax validation failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    } else if (!react) {
      if (accessesParentContext(script))
        errors.push('script accesses a parent browsing context');
      if (!errors.length) this.compileScript(script, errors);
    }
  }

  private scanStyle(style: string, errors: string[]) {
    const rules: Array<[RegExp, string]> = [
      [/@import\b/i, 'style contains @import'],
      [/url\s*\(/i, 'style contains an external resource URL'],
      [/expression\s*\(/i, 'style contains a CSS expression'],
      [
        /(?:behavior|-moz-binding)\s*:/i,
        'style contains an active CSS binding',
      ],
    ];
    this.applyRules(style, rules, errors);
  }

  private scanManifest(manifest: Record<string, unknown>, errors: string[]) {
    const text = JSON.stringify(manifest || {});
    if (/(?:__proto__|prototype|constructor)/i.test(text)) {
      errors.push('manifest contains a forbidden prototype key');
    }
    if (/(?:javascript|data|vbscript)\s*:/i.test(text)) {
      errors.push('manifest contains an unsafe URL scheme');
    }
  }

  private compileScript(source: string, errors: string[]) {
    const normalized = source
      .replace(/^\s*<script\b[^>]*>/i, '')
      .replace(/<\/script>\s*$/i, '')
      .replace(/\bexport\s+default\b/, 'return');
    try {
      new Script(`(function(Vue, ctx, echarts) {\n${normalized}\n})`, {
        filename: 'agent-custom-component.js',
      });
    } catch (error) {
      errors.push(
        `script syntax validation failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private applyRules(
    source: string,
    rules: Array<[RegExp, string]>,
    errors: string[],
  ) {
    rules.forEach(([pattern, message]) => {
      if (pattern.test(source)) errors.push(message);
    });
  }

  private checkLimit(
    errors: string[],
    field: string,
    actual: number,
    limit: number,
  ) {
    if (actual > limit) errors.push(`${field} exceeds ${limit} bytes`);
  }
}
