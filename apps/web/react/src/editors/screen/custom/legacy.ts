import { escapeInlineScript } from './source';
export const customComponentCookieGuardSource = `
    (function () {
      var stringifyError = function (error) {
        if (!error) return '';
        if (typeof error === 'string') return error;
        var parts = [];
        try { if (error.name) parts.push(error.name); } catch (e) {}
        try { if (error.message) parts.push(error.message); } catch (e) {}
        try { parts.push(String(error)); } catch (e) {}
        return parts.join(' ');
      };
      var isIgnorableSandboxCookieError = function (error) {
        var text = stringifyError(error);
        return /cookie/i.test(text) &&
          (/sandboxed/i.test(text) || /allow-same-origin/i.test(text) || /Failed to set/i.test(text));
      };
      window.__GLRICH_IS_IGNORABLE_SANDBOX_ERROR__ = isIgnorableSandboxCookieError;
      window.addEventListener('error', function (event) {
        if (!isIgnorableSandboxCookieError(event && (event.error || event.message))) return;
        try { event.preventDefault(); } catch (error) {}
        try { event.stopImmediatePropagation(); } catch (error) {}
        return true;
      }, true);
      window.addEventListener('unhandledrejection', function (event) {
        if (!isIgnorableSandboxCookieError(event && event.reason)) return;
        try { event.preventDefault(); } catch (error) {}
        try { event.stopImmediatePropagation(); } catch (error) {}
        return true;
      }, true);

      var installCookieGuard = function (targetDocument) {
        var doc = targetDocument || document;
        var view = doc.defaultView || window;
        var descriptor = {
          configurable: true,
          enumerable: true,
          get: function () { return ''; },
          set: function () { return true; }
        };
        var targets = [];
        try { targets.push(doc); } catch (error) {}
        try { targets.push(Object.getPrototypeOf(doc)); } catch (error) {}
        try { targets.push(view.Document && view.Document.prototype); } catch (error) {}
        try { targets.push(view.HTMLDocument && view.HTMLDocument.prototype); } catch (error) {}
        try { targets.push(Document && Document.prototype); } catch (error) {}
        try { targets.push(HTMLDocument && HTMLDocument.prototype); } catch (error) {}
        targets.forEach(function (target) {
          if (!target) return;
          try { Object.defineProperty(target, 'cookie', descriptor); } catch (error) {}
        });
      };
      window.__GLRICH_INSTALL_COOKIE_GUARD__ = installCookieGuard;
      installCookieGuard();
    })();
`

export const customComponentVueRuntimeSource = escapeInlineScript(`
    (function () {
      function normalizeScript(source) {
        return String(source || '')
          .replace(/^\\s*<script\\b[^>]*>/i, '')
          .replace(/<\\/script>\\s*$/i, '')
          .replace(/^\\s*import[^\\n;]*(?:;)?\\s*$/gm, '')
          .replace(/^\\s*export\\s+(?=(const|let|var|function|class)\\b)/gm, '')
          .trim();
      }

      function normalizeProps(props) {
        if (Array.isArray(props)) {
          return props.reduce(function (result, key) {
            result[key] = {};
            return result;
          }, {});
        }
        return props && typeof props === 'object' ? Object.assign({}, props) : {};
      }

      function createBindings(Vue, ctx) {
        return {
          ctx: ctx,
          data: Vue.computed(function () { return ctx.data; }),
          dataset: Vue.computed(function () { return ctx.dataset; }),
          option: Vue.computed(function () { return ctx.option; }),
          manifest: Vue.computed(function () { return ctx.manifest; }),
          size: Vue.computed(function () { return ctx.size; }),
          width: Vue.computed(function () { return ctx.width; }),
          height: Vue.computed(function () { return ctx.height; }),
          value: Vue.computed({
            get: function () { return ctx.value; },
            set: function (value) { ctx.setValue(value); }
          }),
          echarts: window.echarts,
          emit: ctx.emit,
          setValue: ctx.setValue,
          getValue: ctx.getValue,
          refreshData: ctx.refreshData,
          getVariable: ctx.getVariable,
          setVariable: ctx.setVariable,
          resolveImage: ctx.resolveImage
        };
      }

      function scriptPrelude() {
        return [
          'const { ref, reactive, computed, watch, watchEffect, onMounted, onBeforeMount, onBeforeUnmount, onUnmounted, nextTick, defineComponent, h, shallowRef, toRefs } = Vue;',
          'const glrich = ctx;'
        ].join('\\n');
      }

      function evaluateScript(Vue, script, ctx, reportError) {
        var code = normalizeScript(script);
        if (!code) {
          return { mode: 'vue', component: {} };
        }

        try {
          if (/\\bexport\\s+default\\b/.test(code)) {
            return {
              mode: 'vue',
              component: new Function('Vue', 'ctx', 'echarts', scriptPrelude() + '\\n' + code.replace(/\\bexport\\s+default\\b/, 'return'))(Vue, ctx, window.echarts) || {}
            };
          }

          if (/^\\s*(defineComponent\\s*\\(|\\(?\\s*\\{)/.test(code)) {
            return {
              mode: 'vue',
              component: new Function('Vue', 'ctx', 'echarts', scriptPrelude() + '\\nreturn (' + code + ')')(Vue, ctx, window.echarts) || {}
            };
          }

          var lifecycle = new Function(
            'Vue',
            'ctx',
            'echarts',
            scriptPrelude() + '\\n' + code + '\\nreturn { mount: typeof mount === "function" ? mount : null, update: typeof update === "function" ? update : null, unmount: typeof unmount === "function" ? unmount : null };'
          )(Vue, ctx, window.echarts) || {};

          if (lifecycle.mount || lifecycle.update || lifecycle.unmount) {
            return { mode: 'legacy', lifecycle: lifecycle };
          }

          return {
            mode: 'setup',
            setup: new Function(
              'Vue',
              'ctx',
              'echarts',
              scriptPrelude() + '\\nreturn function customComponentSetup(props, setupContext) {\\n' + code + '\\n}'
            )(Vue, ctx, window.echarts)
          };
        } catch (error) {
          reportError(error);
          return { mode: 'vue', component: {} };
        }
      }

      function createVueComponent(Vue, userComponent, template, ctx, reportError) {
        var component = Object.assign({}, userComponent || {});
        var userSetup = component.setup;
        var props = normalizeProps(component.props);
        props.ctx = { type: Object, required: true };
        component.props = props;
        component.template = template || component.template || '<div></div>';
        component.setup = function (props, setupContext) {
          var bindings = createBindings(Vue, props.ctx || ctx);
          var result = {};
          if (typeof userSetup === 'function') {
            try {
              result = userSetup(props, Object.assign({}, setupContext, { ctx: props.ctx || ctx, glrich: props.ctx || ctx })) || {};
            } catch (error) {
              reportError(error);
            }
          }
          if (typeof result === 'function') return result;
          return Object.assign(bindings, result || {});
        };
        return component;
      }

      function createSetupComponent(Vue, setupFactory, template, ctx, reportError) {
        return {
          props: { ctx: { type: Object, required: true } },
          template: template || '<div></div>',
          setup: function (props, setupContext) {
            var bindings = createBindings(Vue, props.ctx || ctx);
            var result = {};
            try {
              result = typeof setupFactory === 'function'
                ? setupFactory(props, Object.assign({}, setupContext, { ctx: props.ctx || ctx, glrich: props.ctx || ctx }))
                : {};
            } catch (error) {
              reportError(error);
            }
            if (typeof result === 'function') return result;
            return Object.assign(bindings, result || {});
          }
        };
      }

      function createLegacyComponent(Vue, lifecycle, template, ctx, reportError) {
        return {
          props: { ctx: { type: Object, required: true } },
          template: template || '<div></div>',
          setup: function (props) {
            var bindings = createBindings(Vue, props.ctx || ctx);
            var mounted = false;
            var run = function (name) {
              var fn = lifecycle && lifecycle[name];
              if (typeof fn !== 'function') return;
              try {
                fn(props.ctx || ctx);
              } catch (error) {
                reportError(error);
              }
            };
            Vue.onMounted(function () {
              mounted = true;
              run('mount');
            });
            Vue.watch(
              function () { return [props.ctx.data, props.ctx.dataset, props.ctx.option, props.ctx.value]; },
              function () {
                if (mounted) run('update');
              },
              { deep: true }
            );
            Vue.onBeforeUnmount(function () { run('unmount'); });
            return bindings;
          }
        };
      }

      window.__GLRICH_CREATE_CUSTOM_COMPONENT_RUNTIME__ = function (options) {
        var Vue = window.Vue;
        if (!Vue) {
          throw new Error('Vue runtime is not available');
        }

        var root = options.root;
        var input = options.input || {};
        var reportError = options.reportError || function () {};
        var state = Vue.reactive({
          el: Vue.markRaw ? Vue.markRaw(root) : root,
          data: options.initial.data,
          dataset: options.initial.dataset,
          option: options.initial.option,
          manifest: input.manifest || {},
          value: options.initial.value,
          size: { width: 0, height: 0 },
          width: 0,
          height: 0,
          variables: options.initial.variables || {},
          emit: function (eventKey, payload) {
            parent.postMessage({ type: 'glrich-custom-event', eventKey: eventKey, payload: payload }, '*');
          },
          setValue: function (value) {
            state.value = value;
            parent.postMessage({ type: 'glrich-custom-set-value', value: value }, '*');
          },
          getValue: function () {
            return state.value;
          },
          refreshData: function () {
            parent.postMessage({ type: 'glrich-custom-refresh-data' }, '*');
          },
          getVariable: function (name) {
            return state.variables ? state.variables[name] : undefined;
          },
          resolveImage: function (url) {
            return window.__glrichResolveImage(url);
          },
          setVariable: function (name, value) {
            if (!state.variables) state.variables = {};
            state.variables[name] = value;
            parent.postMessage({ type: 'glrich-custom-set-variable', name: name, value: value }, '*');
            return true;
          }
        });

        var style = document.createElement('style');
        style.textContent = input.style || '';
        document.head.appendChild(style);
        var resizeObserver = null;
        var resizeRaf = 0;
        var notifyResize = function () {
          if (resizeRaf) return;
          resizeRaf = requestAnimationFrame(function () {
            resizeRaf = 0;
            var rect = root.getBoundingClientRect();
            var width = Math.max(0, Math.round(rect.width));
            var height = Math.max(0, Math.round(rect.height));
            if (state.width === width && state.height === height) return;
            state.width = width;
            state.height = height;
            state.size = { width: width, height: height };
            try { window.dispatchEvent(new Event('resize')); } catch (error) {}
          });
        };

        var evaluated = evaluateScript(Vue, input.script, state, reportError);
        var component;
        if (evaluated.mode === 'legacy') {
          component = createLegacyComponent(Vue, evaluated.lifecycle, input.template, state, reportError);
        } else if (evaluated.mode === 'setup') {
          component = createSetupComponent(Vue, evaluated.setup, input.template, state, reportError);
        } else {
          component = createVueComponent(Vue, evaluated.component, input.template, state, reportError);
        }

        var app = Vue.createApp(component, { ctx: state });
        app.config.errorHandler = function (error) { reportError(error); };
        app.config.warnHandler = function (message) {
          parent.postMessage({ type: 'glrich-custom-log', level: 'warn', message: String(message || '') }, '*');
        };
        app.mount(root);
        notifyResize();
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(notifyResize);
          resizeObserver.observe(root);
          resizeObserver.observe(document.documentElement);
        } else {
          window.addEventListener('resize', notifyResize);
        }

        return {
          ctx: state,
          update: function (message) {
            state.data = message.data;
            state.dataset = message.dataset;
            state.option = message.option || {};
            state.manifest = message.manifest || {};
            state.variables = message.variables || {};
            state.value = message.value;
            notifyResize();
          },
          destroy: function () {
            if (resizeObserver) resizeObserver.disconnect();
            if (resizeRaf) cancelAnimationFrame(resizeRaf);
            window.removeEventListener('resize', notifyResize);
            app.unmount();
            if (style.parentNode) style.parentNode.removeChild(style);
          }
        };
      };
    })();
`)
