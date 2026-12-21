export {
  DOMAIN_PREFIX,
  PROVIDER_TOOL_NAME_PATTERN,
  findToolByProviderName,
  fromProviderToolName,
  toProviderToolName,
  DESTRUCTIVE_RISK,
  canMixDomains,
  findTool,
  routeToolCall,
  validateRegistry,
  visibleTools,
} from './registry';
export type {
  AgentToolDef,
  RegistryIssue,
  RouteDecision,
  ToolDomain,
  ToolRisk,
  ToolTarget,
} from './registry';

export {
  scoreTools,
  searchTools,
  toProviderTools,
  toToolCatalogBlock,
} from './search';
export type { ScoredTool, ToolSearchOptions } from './search';
