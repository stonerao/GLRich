import type { IndustrialAgentTool } from './tools.js';

export const industrialAgentTools: readonly IndustrialAgentTool[] = [
  {
    "name": "get_page_state",
    "domain": "scene",
    "description": "读取当前工作台、相机、选中对象及操作条件",
    "parameters": {
      "type": "object",
      "properties": {},
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "list_actions",
    "domain": "scene",
    "description": "列出实际可操作的页面功能及 enabled、condition。仅回答用户要求且真实回执提供的信息；若要求动作总数，取实际返回数组长度，条件分类逐项按 enabled 原值核对。不附加未请求的操作数或类别数，不把 null 当 false 或自行补计。",
    "parameters": {
      "type": "object",
      "properties": {},
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "get_scene_summary",
    "domain": "scene",
    "description": "读取实际场景的 total、counts、modelMeshes，按用户所需字段直接复述，note 原样引用。不自行重算合计、类别数或差额，不补充回执未提供的统计，也不推断物理对象完全去重或网格计入规则。",
    "parameters": {
      "type": "object",
      "properties": {},
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "list_objects",
    "domain": "scene",
    "description": "查询场景物体，支持名称、类别、区域和当前视野筛选。用户明确页大小时按其 limit 请求；分页状态仅按真实 hasMore 和 next，没有 next 不可建议续页。下一批/下一页必须用本工具及 page:next，复制上一页 next.args 的语义筛选，不得用增大 limit 代替翻页。未请求不追加操作建议。",
    "parameters": {
      "type": "object",
      "properties": {
        "page": {
          "type": "string",
          "enum": ["next"],
          "description": "继续当前宿主刚返回的对象分页；只传 page 和返回的语义筛选，offset/limit 由可信游标解析，不得编造数值。"
        },
        "query": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        },
        "kind": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        },
        "area": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        },
        "inView": {
          "type": "boolean"
        },
        "offset": {
          "type": "integer",
          "minimum": 0
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 50
        }
      },
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "get_object",
    "domain": "scene",
    "description": "读取物体详情、位置、尺寸与业务状态",
    "parameters": {
      "type": "object",
      "properties": {
        "ref": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500,
          "description": "Semantic reference resolved uniquely against trusted runtime facts; never invent identifiers."
        }
      },
      "required": [
        "ref"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "get_view_objects",
    "domain": "scene",
    "description": "读取当前镜头首批物体及屏幕位置，x 越大越靠右。默认不传 limit；下一批须改用 list_objects 并复制返回的 next.args，不能增大 limit 代替翻页",
    "parameters": {
      "type": "object",
      "properties": {
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 50
        }
      },
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "focus_object",
    "domain": "scene",
    "description": "拉近并完整呈现物体；先查询 ID，可选择观察方向",
    "parameters": {
      "type": "object",
      "properties": {
        "view": {
          "type": "string",
          "enum": [
            "current",
            "front",
            "back",
            "left",
            "right",
            "top"
          ]
        },
        "ref": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500,
          "description": "Semantic reference resolved uniquely against trusted runtime facts; never invent identifiers."
        }
      },
      "required": [
        "ref"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "select_object",
    "domain": "scene",
    "description": "选择物体并同步业务详情",
    "parameters": {
      "type": "object",
      "properties": {
        "ref": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500,
          "description": "Semantic reference resolved uniquely against trusted runtime facts; never invent identifiers."
        }
      },
      "required": [
        "ref"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "zoom_camera",
    "domain": "scene",
    "description": "相对当前观察中心拉近或拉远；factor 大于 1 表示拉近",
    "parameters": {
      "type": "object",
      "properties": {
        "factor": {
          "type": "number",
          "minimum": 0.2,
          "maximum": 5
        }
      },
      "required": [
        "factor"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "orbit_object",
    "domain": "scene",
    "description": "围绕当前观察中心转动镜头；degrees 为水平角度",
    "parameters": {
      "type": "object",
      "properties": {
        "degrees": {
          "type": "number",
          "minimum": -360,
          "maximum": 360
        },
        "elevation": {
          "type": "number",
          "minimum": 5,
          "maximum": 85
        }
      },
      "required": [
        "degrees"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "frame_objects",
    "domain": "scene",
    "description": "让多个物体同时完整进入镜头",
    "parameters": {
      "type": "object",
      "properties": {
        "refs": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500,
            "description": "使用查询工具返回的真实对象 ID，不猜测 ID。"
          },
          "minItems": 1,
          "maxItems": 100,
          "description": "Semantic reference resolved uniquely against trusted runtime facts; never invent identifiers."
        }
      },
      "required": [
        "refs"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "restore_camera",
    "domain": "scene",
    "description": "恢复 Agent 观察物体前的相机",
    "parameters": {
      "type": "object",
      "properties": {},
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "set_camera_preset",
    "domain": "page",
    "description": "切换厂区总览或厂区近景",
    "parameters": {
      "type": "object",
      "properties": {
        "preset": {
          "type": "string",
          "enum": [
            "overview",
            "detail"
          ]
        }
      },
      "required": [
        "preset"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_object_visibility",
    "domain": "scene",
    "description": "显示或隐藏指定物体",
    "parameters": {
      "type": "object",
      "properties": {
        "visible": {
          "type": "boolean"
        },
        "ref": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500,
          "description": "Semantic reference resolved uniquely against trusted runtime facts; never invent identifiers."
        }
      },
      "required": [
        "ref",
        "visible"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "isolate_objects",
    "domain": "scene",
    "description": "单独查看指定物体，暂时隐藏其他模型对象",
    "parameters": {
      "type": "object",
      "properties": {
        "refs": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500,
            "description": "使用查询工具返回的真实对象 ID，不猜测 ID。"
          },
          "minItems": 1,
          "maxItems": 100,
          "description": "Semantic reference resolved uniquely against trusted runtime facts; never invent identifiers."
        }
      },
      "required": [
        "refs"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "restore_visibility",
    "domain": "scene",
    "description": "恢复 Agent 修改过的物体可见性",
    "parameters": {
      "type": "object",
      "properties": {},
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "set_workspace",
    "domain": "page",
    "description": "切换厂区运行、工序业务、指标看板或生产流程",
    "parameters": {
      "type": "object",
      "properties": {
        "workspace": {
          "type": "string",
          "enum": [
            "operations",
            "business",
            "dashboard",
            "production"
          ]
        },
        "process": {
          "type": "string",
          "enum": [
            "yhloverview",
            "rawmaterial",
            "dissolve",
            "decompose",
            "redmud",
            "storage",
            "yhlcamera"
          ]
        }
      },
      "required": [
        "workspace"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_render_mode",
    "domain": "page",
    "description": "切换原始画面、结构增强或柔和日光",
    "parameters": {
      "type": "object",
      "properties": {
        "mode": {
          "type": "string",
          "enum": [
            "original",
            "structure",
            "daylight"
          ]
        }
      },
      "required": [
        "mode"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_scene_only",
    "domain": "page",
    "description": "开启或关闭仅查看场景",
    "parameters": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean"
        }
      },
      "required": [
        "enabled"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_fullscreen",
    "domain": "page",
    "description": "进入或退出全屏；进入全屏需要用户点击助手中的确认按钮",
    "parameters": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean"
        }
      },
      "required": [
        "enabled"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_panel",
    "domain": "workspace",
    "description": "展开或收起画面设置、详情、演示工具、任务、图例和指标看板左右面板",
    "parameters": {
      "type": "object",
      "properties": {
        "panel": {
          "type": "string",
          "enum": [
            "render",
            "details",
            "demo",
            "task",
            "info",
            "left",
            "right"
          ]
        },
        "opened": {
          "type": "boolean"
        }
      },
      "required": [
        "panel",
        "opened"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "open_dashboard_metric",
    "domain": "dashboard",
    "description": "打开指标看板的物料或产成品趋势，先读取看板指标 ID",
    "parameters": {
      "type": "object",
      "properties": {
        "metric": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        }
      },
      "required": [
        "metric"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_filters",
    "domain": "workspace",
    "description": "设置当前工作台的对象类别、搜索词、异常或区域筛选；空 keyword 用 clearSearch",
    "parameters": {
      "type": "object",
      "properties": {
        "category": {
          "type": "string",
          "enum": [
            "all",
            "vehicle",
            "person",
            "device",
            "inspection"
          ]
        },
        "keyword": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        },
        "clearSearch": {
          "type": "boolean"
        },
        "onlyIssues": {
          "type": "boolean"
        },
        "inspectionKind": {
          "type": "string",
          "enum": [
            "all",
            "drone",
            "robot"
          ]
        },
        "area": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        },
        "clearArea": {
          "type": "boolean"
        }
      },
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "set_playback",
    "domain": "workspace",
    "description": "设置运行演示或生产流程播放状态、速度与时间；seconds 是从起点算起的秒数",
    "parameters": {
      "type": "object",
      "properties": {
        "playing": {
          "type": "boolean"
        },
        "rate": {
          "type": "number",
          "enum": [
            1,
            5,
            20
          ]
        },
        "seconds": {
          "type": "number",
          "minimum": 0
        },
        "restart": {
          "type": "boolean"
        }
      },
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "set_scenario",
    "domain": "workspace",
    "description": "切换当前工作台的演示情景；先通过页面状态查看可选值",
    "parameters": {
      "type": "object",
      "properties": {
        "scenario": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        }
      },
      "required": [
        "scenario"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_tracks",
    "domain": "operations",
    "description": "控制巡视历史轨迹、后续计划和轨迹范围",
    "parameters": {
      "type": "object",
      "properties": {
        "history": {
          "type": "boolean"
        },
        "future": {
          "type": "boolean"
        },
        "all": {
          "type": "boolean"
        },
        "range": {
          "type": "string",
          "enum": [
            "recent",
            "mission"
          ]
        }
      },
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "follow_object",
    "domain": "operations",
    "description": "开启或关闭动态对象跟随",
    "parameters": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean"
        },
        "ref": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500,
          "description": "Semantic reference resolved uniquely against trusted runtime facts; never invent identifiers."
        }
      },
      "required": [
        "ref",
        "enabled"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_inspection_view",
    "domain": "operations",
    "description": "切换巡视对象的第三人称或监视视角，或退出该视角",
    "parameters": {
      "type": "object",
      "properties": {
        "mode": {
          "type": "string",
          "enum": [
            "external",
            "monitor",
            "exit"
          ]
        },
        "ref": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500,
          "description": "Semantic reference resolved uniquely against trusted runtime facts; never invent identifiers."
        }
      },
      "required": [
        "mode"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "inspection_command",
    "domain": "operations",
    "description": "执行页面已有巡视任务控制；必须遵守当前状态和回放只读约束",
    "parameters": {
      "type": "object",
      "properties": {
        "action": {
          "type": "string",
          "enum": [
            "start",
            "pause",
            "resume",
            "return",
            "route",
            "online",
            "offline"
          ]
        },
        "routeRef": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500,
          "description": "Semantic reference resolved uniquely against trusted runtime facts; never invent identifiers."
        }
      },
      "required": [
        "action"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "read_details",
    "domain": "workspace",
    "description": "读取当前工作台详情：workspace=dashboard 且 args.section=metrics 可直接读取看板指标目录（已打开指标时返回该指标），无需选择对象且不传 process；process 仅用于 business 工序。workspace=production 可直接读取当前流程状态、章节及支路目录，无需选择对象。对象工作台的指标、趋势、任务、记录或异常需先查询并唯一选中实际对象。工具 schema 已在当前目录中，不必重复 list_actions；拿到本次查询所需真实数据后，按要求在 message 回答并返回 actions:[]",
    "parameters": {
      "type": "object",
      "properties": {
        "section": {
          "type": "string",
          "enum": [
            "all",
            "metrics",
            "trend",
            "tasks",
            "records",
            "alarms"
          ]
        }
      },
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "open_monitor",
    "domain": "workspace",
    "description": "打开所选对象关联的监控画面",
    "parameters": {
      "type": "object",
      "properties": {},
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "close_dialog",
    "domain": "workspace",
    "description": "关闭监控、任务表单或指标弹窗",
    "parameters": {
      "type": "object",
      "properties": {},
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "create_task",
    "domain": "workspace",
    "description": "按页面规则保存所选对象的检查任务，参数须由用户提供",
    "parameters": {
      "type": "object",
      "properties": {
        "title": {
          "type": "string",
          "minLength": 1,
          "maxLength": 60
        },
        "owner": {
          "type": "string",
          "minLength": 1,
          "maxLength": 30
        },
        "dueAt": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500,
          "description": "本地时间 YYYY-MM-DDTHH:mm，必须晚于当前时间。"
        },
        "inspectionRecordRef": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500,
          "description": "仅当用户明确从已保存巡视记录派单时提供该记录的语义引用；须先查询记录，不得猜测或自动选择最新记录。"
        },
        "note": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        }
      },
      "required": [
        "title",
        "owner",
        "dueAt",
        "note"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "advance_task",
    "domain": "workspace",
    "description": "按页面规则推进或退回检查任务，须提供处理说明",
    "parameters": {
      "type": "object",
      "properties": {
        "note": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        },
        "action": {
          "type": "string",
          "enum": [
            "advance",
            "return"
          ]
        },
        "taskRef": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500,
          "description": "Semantic reference resolved uniquely against trusted runtime facts; never invent identifiers."
        }
      },
      "required": [
        "taskRef",
        "note"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "recover_signal",
    "domain": "workspace",
    "description": "模拟当前异常信号恢复",
    "parameters": {
      "type": "object",
      "properties": {},
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "save_inspection_record",
    "domain": "workspace",
    "description": "保存所选巡视对象的观察记录",
    "parameters": {
      "type": "object",
      "properties": {
        "result": {
          "type": "string",
          "enum": [
            "正常",
            "发现问题",
            "待人工确认"
          ]
        },
        "note": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        }
      },
      "required": [
        "result",
        "note"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_flow_stage",
    "domain": "production",
    "description": "选择生产流程章节，stage 使用页面返回的章节 ID 或名称",
    "parameters": {
      "type": "object",
      "properties": {
        "stage": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        }
      },
      "required": [
        "stage"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "step_flow",
    "domain": "production",
    "description": "切换上一或下一生产工序",
    "parameters": {
      "type": "object",
      "properties": {
        "direction": {
          "type": "integer",
          "enum": [
            -1,
            1
          ]
        }
      },
      "required": [
        "direction"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_flow_branch",
    "domain": "production",
    "description": "显示或隐藏生产流程回用及辅助分支",
    "parameters": {
      "type": "object",
      "properties": {
        "branch": {
          "type": "string",
          "enum": [
            "mother",
            "seed",
            "redmud",
            "utility"
          ]
        },
        "enabled": {
          "type": "boolean"
        }
      },
      "required": [
        "branch",
        "enabled"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "open_process_detail",
    "domain": "production",
    "description": "从生产流程进入当前工序的关联业务",
    "parameters": {
      "type": "object",
      "properties": {},
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "set_feature",
    "domain": "business",
    "description": "选择工序业务功能，使用页面状态给出的 feature ID",
    "parameters": {
      "type": "object",
      "properties": {
        "feature": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        }
      },
      "required": [
        "feature"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_business_date",
    "domain": "business",
    "description": "切换业务日期，历史日期遵循页面只读限制",
    "parameters": {
      "type": "object",
      "properties": {
        "date": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500,
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
        }
      },
      "required": [
        "date"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_favorite",
    "domain": "business",
    "description": "设置所选业务对象收藏状态",
    "parameters": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean"
        }
      },
      "required": [
        "enabled"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "update_alarm",
    "domain": "business",
    "description": "按现有业务规则确认、处理、模拟恢复或复核异常",
    "parameters": {
      "type": "object",
      "properties": {
        "action": {
          "type": "string",
          "enum": [
            "acknowledge",
            "process",
            "recover",
            "complete"
          ]
        }
      },
      "required": [
        "action"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_animations",
    "domain": "business",
    "description": "设置工序业务动画是否播放",
    "parameters": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean"
        }
      },
      "required": [
        "enabled"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "set_tour",
    "domain": "business",
    "description": "设置监控轮巡或工序巡检是否运行",
    "parameters": {
      "type": "object",
      "properties": {
        "kind": {
          "type": "string",
          "enum": [
            "monitor",
            "inspection"
          ]
        },
        "enabled": {
          "type": "boolean"
        }
      },
      "required": [
        "kind",
        "enabled"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "step_tour",
    "domain": "business",
    "description": "查看下一个监控点或工序巡检点",
    "parameters": {
      "type": "object",
      "properties": {
        "kind": {
          "type": "string",
          "enum": [
            "monitor",
            "inspection"
          ]
        }
      },
      "required": [
        "kind"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "focus_area",
    "domain": "business",
    "description": "定位当前工序中的业务区域",
    "parameters": {
      "type": "object",
      "properties": {
        "area": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        }
      },
      "required": [
        "area"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "select_record",
    "domain": "business",
    "description": "选择业务记录并显示关联方向；recordRef 使用 read_details 返回的记录名称或引用，由代码唯一解析",
    "parameters": {
      "type": "object",
      "properties": {
        "recordRef": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        }
      },
      "required": [
        "recordRef"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "reset_labels",
    "domain": "business",
    "description": "恢复工序场景的标签聚合",
    "parameters": {
      "type": "object",
      "properties": {},
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "prepare_walk",
    "domain": "page",
    "description": "准备第一人称漫游，可选地面坐标；鼠标锁定需要用户点击继续漫游",
    "parameters": {
      "type": "object",
      "properties": {
        "ref": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500,
          "description": "Optional semantic road/object reference. Position is resolved from actual scene bounds."
        }
      },
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "exit_walk",
    "domain": "page",
    "description": "退出第一人称漫游",
    "parameters": {
      "type": "object",
      "properties": {},
      "required": [],
      "additionalProperties": false
    }
  },
  {
    "name": "set_collision_debug",
    "domain": "page",
    "description": "显示或隐藏第一人称碰撞白模",
    "parameters": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean"
        }
      },
      "required": [
        "enabled"
      ],
      "additionalProperties": false
    }
  }
];
