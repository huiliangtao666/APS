import {code,document,requirements,scenarios} from './collaboration-reference-content.mjs';

export const businessContent={
 requirements,
 code,
 ontology:[
  {id:'aps-ontology-v7',title:'生产排程知识图谱',createdAt:'2026-11-04',meta:'v7 · 三层字段连线',summary:'沿着业务流程查看排程涉及的对象、规则和证据，再追溯到底层字段与输入资料。',
   links:[document('图谱版本与来源说明','docs/issue-log/2026-11-04/ontology-v7/README.md')]},
 ],
 scenarios,
};

export const workspaceRoles=[
 {id:'APS-PM',name:'项目协调',summary:'核对需求与变更，协调实施和验收，维护开发任务及进度。'},
 {id:'APS-Dev',name:'开发与自测',summary:'实现需求、修正缺陷，运行任务级测试并交付验证证据。'},
 {id:'APS-Test',name:'开发与任务级自测',summary:'按已分配范围实施和自测，与开发工作区协作。'},
 {id:'APS-Test2',name:'历史测试与结果核对',summary:'保留并核对历史测试证据，处理本工作区的已授权专项。'},
 {id:'APS-QA',name:'业务验收',summary:'在场景、数据和版本就绪后组织业务验收和复验。'},
 {id:'APS-Design',name:'业务设计资料',summary:'提供已有需求设计、业务规则及验证场景说明。'},
];

export const developmentSummaries={
 172:{title:'AI 协作工作台',summary:'在 APS 内集中查阅项目资料、排程对话、问题处理和协作任务，沿用原有业务入口与处理记录。'},
 170:{title:'每日联动',summary:'把当天资料确认、计划采用、实际生产发货、采购收货和次日承接串成完整业务日流程。'},
 157:{title:'按天与分钟',summary:'分别支持按日比较交期与产能，以及按分钟核对工序和资源占用。选择粒度后使用对应的计划和数据。'},
 156:{title:'多方案试算',summary:'在同一个基准计划上比较不同方案的交期和资源影响，核对差异后采用其中一个方案。'},
 155:{title:'紧急插单',summary:'在保留实际执行情况的前提下，将新需求加入计划，查看原需求交期和原排程的变化。'},
 146:{title:'每日数据模拟',summary:'准备每日业务数据和事件，保存可恢复的模拟状态，用于核对每日计划与执行。'},
 141:{title:'排程策略',summary:'按本次业务条件选择排程策略，并在结果中核对采用的方式及适用范围。'},
 140:{title:'生产主计划',summary:'按日查看需求、供应和差额，点开指标查看取数范围、业务含义及支持明细。'},
 50:{title:'排程结果',summary:'按需求交付、设备、人员工装、物料和工序核对同一计划，并查询造成未排或迟交的原因。'},
 45:{title:'排程三步',summary:'把准备本次需求、选择计算策略和核对结果串成一条流程，保存当前业务范围与计划版本。'},
 49:{title:'五类业务查询',summary:'在同一计划版本下查询物料清单、需求、库存、产能及补料，并按筛选范围导出。'},
};
