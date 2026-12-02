// Generated preparation assessment, never an approval or test verdict.
export const ruleMaturity={
  "schemaVersion": 1,
  "assessedAt": "2026-12-02T02:09:49.771Z",
  "sourceSha": "50b64ce7a2ee84b1cdc09b95957bd0d426fd38df",
  "framework": {
    "title": "人机协同知识框架 · APS",
    "version": "20261201_v0.1",
    "slide": 5,
    "file": "人机协同知识框架 · APS_20261201_v0.1.pptx",
    "sha256": "334b7720ee7dfa244fed4e5e952d57e8cd13e080d931e083e0d1c65cf438f74d"
  },
  "basis": "依据PPT第5页进行AI初评。候选级别描述现有准备证据，不代表业务生效、考题批准或本次测试通过。",
  "levels": [
    {
      "id": "L0",
      "title": "一句话",
      "criterion": "已记下来源和情境。"
    },
    {
      "id": "L1",
      "title": "定义清楚",
      "criterion": "范围、条件、例外及责任人清楚，并由提出人确认。"
    },
    {
      "id": "L2",
      "title": "有考题",
      "criterion": "已有场景、数据和预期，并经有权人员确认。"
    },
    {
      "id": "L3",
      "title": "可执行",
      "criterion": "声明范围内逐次变更自动检查，检查器用错误结果验过。"
    }
  ],
  "counts": {
    "L0": 0,
    "L1": 10,
    "L2": 74,
    "L3": 0
  },
  "assessments": {
    "local-reschedule": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已写清整批保留与释放的边界，并找到整单补排、不挤掉原安排的工程考题。",
      "scenarios": [
        {
          "title": "minute backfill moves an entire order to a later shift and keeps the original tasks",
          "line": 315,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "整单移动到后续班次时保留原有任务。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L315",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "还需补齐各局部重排入口的共同边界，确认隔离试排与执行计划不可混用的考题。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "production-status": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有区分待确认、未开工、在制和待质检数量的具体考题，能核对不能把完工量重复当库存。",
      "scenarios": [
        {
          "title": "manufacturing splits confirmed unstarted and actual WIP; missing QC is not reported as zero",
          "line": 15,
          "path": "qa/material-indicators.test.mjs",
          "scope": "区分已确认未开工与实际在制，缺少质检结论时不伪造合格数量。",
          "sha256": "e25d6939c5c5c1b674e124a0474f681da0e9271cbacb5ccb819b22c22f1f6f1d",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/material-indicators.test.mjs#L15",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "risk-provenance": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有风险卡考题，区分原始库存、配方参考与冻结分配记录，不将参考批次误当实际领料。",
      "scenarios": [
        {
          "title": "risk overview shows saved dates and quantity, keeps original inventory/BOM distinct from allocation",
          "line": 6,
          "path": "qa/material-risk-card.test.mjs",
          "scope": "核对保存的日期与数量，原始库存和配方不冒充分配记录。",
          "sha256": "d5dc56b07df591d0d33393899c8fae83a7f9f3bb9c687fd4c773f9bb1e8c05ef",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/material-risk-card.test.mjs#L6",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "time-origin": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有日期和分钟边界考题，但日模型、分钟模型及历史原点仍应按各自适用范围确认。",
      "scenarios": [
        {
          "title": "calendar conversion: inclusive tail, leap/invalid dates, negative days and offset minute precision",
          "line": 93,
          "path": "qa/query-reports.test.mjs",
          "scope": "检查尾窗、闰日、负日序及带偏移的分钟换算。",
          "sha256": "04a1244c2c400c9db4ba6b2da080ba45b610aa3f07f4ad769a993da602823e46",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/query-reports.test.mjs#L93",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "minute evidence dates use the saved local minute origin even when it differs from day zero",
          "line": 26,
          "path": "qa/material-risk-card.test.mjs",
          "scope": "历史运行使用自己保存的分钟原点。",
          "sha256": "d5dc56b07df591d0d33393899c8fae83a7f9f3bb9c687fd4c773f9bb1e8c05ef",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/material-risk-card.test.mjs#L26",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "demand-scope": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有冻结需求集合和需求状态的考题，能检查取消、预测与重复需求的部分边界。",
      "scenarios": [
        {
          "title": "forecast orders retain a distinct type marker and quantities are not converted across units",
          "line": 31,
          "path": "src/lib/orders.test.mjs",
          "scope": "预测保留独立类型，数量不跨单位转换。",
          "sha256": "6ad98ef7140b7a6e12bcbbda120795f690ab5abec73fe7633c71f9bc7f29b268",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/orders.test.mjs#L31",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "strategies use one frozen selection, verify each, deduplicate and save only the chosen plan",
          "line": 200,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "不同策略使用同一冻结需求集合。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L200",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "line-scope": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "单线范围已有跨线和无归属反例，工程考题能明确指出不允许的资源或订单。",
      "scenarios": [
        {
          "title": "blocks orders spanning more than one line",
          "line": 16,
          "path": "src/lib/line-scope.test.mjs",
          "scope": "跨多条产线的订单会被拒绝。",
          "sha256": "6eda6c7474c4ba7f280c17022404af9530c2b9dd815a015f4f5ddd34c2648c01",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/line-scope.test.mjs#L16",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "blocks resources assigned to another line, including unused resources",
          "line": 21,
          "path": "src/lib/line-scope.test.mjs",
          "scope": "属于其他产线的资源不能混入。",
          "sha256": "6eda6c7474c4ba7f280c17022404af9530c2b9dd815a015f4f5ddd34c2648c01",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/line-scope.test.mjs#L21",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "demand-order": {
      "level": "L1",
      "label": "L1 候选 · 定义清楚",
      "provisional": true,
      "summary": "已解释不同排序方式和并列顺序，但本条跨多个入口，尚未定位覆盖全部优先级方向与并列条件的一套独立考题。",
      "scenarios": [],
      "gaps": [
        "需要业务确认各入口的优先级方向，并为同优先级、同交期和输入顺序分别补考题。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "先补齐可手算或可复现的场景、数据和预期，再交有权人员确认。"
      ],
      "nextStep": "确认本条的范围、例外与维护责任人，并制作正常、边界和反例考题。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "本轮未重跑该规则的业务验证；尚未关联到覆盖本条完整范围的考题，不把代码存在当作验证通过。"
    },
    "material-identity": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "主数据已有物料身份和引用关系考题，但制造、采购等补给含义仍需按业务范围签认。",
      "scenarios": [
        {
          "title": "FR-002 catches unknown product and material references used by orders, routes, and dependencies",
          "line": 21,
          "path": "src/lib/master-data.test.mjs",
          "scope": "订单、路线和资源依赖中的未知物料或产品引用会被指出。",
          "sha256": "8d7a81072d02aaa46cf0cf7a11985822799478f0deee81ea31047dac950293ad",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/master-data.test.mjs#L21",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "unit-conversion": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有明确单位换算的工程场景，能够核对包装数量、重量和时间速率不混用。",
      "scenarios": [
        {
          "title": "PACK04 explicit kg/piece/bag conversion and hour/minute rate units use exact source factors, no efficiency",
          "line": 29,
          "path": "qa/pack-batch.test.mjs",
          "scope": "按显式系数换算千克、件、袋和小时、分钟。",
          "sha256": "070515666815c7c220d8082b3128cb7b389946e649029b38503d8910ef1b729a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/pack-batch.test.mjs#L29",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "quantity-precision": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有0.1kg真实缺口和精确量化的反例，能够检查显示或小数误差不会吞掉缺料。",
      "scenarios": [
        {
          "title": "FR020 exact0.1kg shortage is not forgiven and waiting/expired expected lots cannot be consumed",
          "line": 46,
          "path": "src/lib/material-allocation.test.mjs",
          "scope": "0.1kg缺口不会被容差抹掉，未就绪批次不能耗用。",
          "sha256": "636d0508f5aeab7508af7ef7941620d3c89b05dad23e56e4777e933005dc196a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/material-allocation.test.mjs#L46",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "bom-basis": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有原始配方与收率不重复扣减的精确算例，但归并规则涉及的各模型仍需分别确认。",
      "scenarios": [
        {
          "title": "original six-place BOM/yield is exact; no simpler fraction or second yield deduction",
          "line": 43,
          "path": "qa/solver-choice-exact.test.mjs",
          "scope": "保留原始六位配方与收率，不二次扣收率。",
          "sha256": "d76c6b2553988e34b7007d747fc50af78da4dce3da6c985298b6b35b1a84f013",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/solver-choice-exact.test.mjs#L43",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "bom-version": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已找到配方版本、日期与投料引用的工程考题，能核对部分冲突和日期边界。",
      "scenarios": [
        {
          "title": "FR-003 rejects duplicate version lines and inconsistent effective date inside a version",
          "line": 19,
          "path": "src/lib/bom-config.test.mjs",
          "scope": "重复版本行及版本内不一致的生效日期被拒绝。",
          "sha256": "7159e93367c7cc3de6acc56b33e07d5f1e056233cc1c53a7c66835d174a6bf0f",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/bom-config.test.mjs#L19",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "FR020 feed-date expiry and BOM effective date share the v0.3 factory midnight boundary",
          "line": 60,
          "path": "src/lib/material-allocation.test.mjs",
          "scope": "投料日期下的效期和配方生效边界保持一致。",
          "sha256": "636d0508f5aeab7508af7ef7941620d3c89b05dad23e56e4777e933005dc196a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/material-allocation.test.mjs#L60",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "还需把产品适用范围、分钟投料工序映射和跨入口版本冲突纳入本条的确认范围。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "production-loss": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有加权收率、目标投入及显式零覆盖的精确算例，能够核对损耗不是简单平均。",
      "scenarios": [
        {
          "title": "C02-weighted-example",
          "line": 14,
          "path": "qa/bom-loss-selftest.mjs",
          "scope": "用明确配方核对加权产出与总收率。",
          "sha256": "6c21137bac5266c5e1a2e0e5868497552d0cd5627bf35c768fc5b4271f6d9d21",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/bom-loss-selftest.mjs#L14",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "C04-explicit-zero-missing-clear-unified",
          "line": 19,
          "path": "qa/bom-loss-selftest.mjs",
          "scope": "检查显式零、继承与清除覆盖的差别。",
          "sha256": "6c21137bac5266c5e1a2e0e5868497552d0cd5627bf35c768fc5b4271f6d9d21",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/bom-loss-selftest.mjs#L19",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "delivery-window": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有生产完工、等待和到货边界的具体考题，但条件性交付不代表现场交付承诺。",
      "scenarios": [
        {
          "title": "FR023 AC18 12:00 production plus120 wait delivers14:00 vs13:00; conditional quantity and dates",
          "line": 13,
          "path": "qa/delivery.test.mjs",
          "scope": "用明确的完工与等待分钟计算条件性交付日期。",
          "sha256": "4f5c77bf9b8f3157a31b621ddb201919d4522b6682c5e31a4fac0c76683c32e5",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/delivery.test.mjs#L13",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "FR023 exact due boundary is conditional only; wait missing is unknown rather than0",
          "line": 18,
          "path": "qa/delivery.test.mjs",
          "scope": "缺等待条件保留未知，不自动当零。",
          "sha256": "4f5c77bf9b8f3157a31b621ddb201919d4522b6682c5e31a4fac0c76683c32e5",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/delivery.test.mjs#L18",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "shelf-life": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有批次效期、待检状态和客户余保相关工程场景，仍需按实际模型明确完整适用范围。",
      "scenarios": [
        {
          "title": "FR020 FEFO checks expiry/status/time/quantity together, excludes frozen,pending,rejected and over-occupied",
          "line": 20,
          "path": "src/lib/material-allocation.test.mjs",
          "scope": "一起检查质量、数量、可用时点与到期资格。",
          "sha256": "636d0508f5aeab7508af7ef7941620d3c89b05dad23e56e4777e933005dc196a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/material-allocation.test.mjs#L20",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "FR023 exact due boundary is conditional only; wait missing is unknown rather than0",
          "line": 18,
          "path": "qa/delivery.test.mjs",
          "scope": "交付边界仍保留条件性与未知项。",
          "sha256": "4f5c77bf9b8f3157a31b621ddb201919d4522b6682c5e31a4fac0c76683c32e5",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/delivery.test.mjs#L18",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "safety-stock": {
      "level": "L1",
      "label": "L1 候选 · 定义清楚",
      "provisional": true,
      "summary": "覆盖天数与固定量已经用业务语言区分；尚未定位覆盖两种方式、参考需求口径和冲突处理的完整业务考题。",
      "scenarios": [],
      "gaps": [
        "先确认采用哪种目标和需求统计口径，再给出可手算的两种方式及冲突反例。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "先补齐可手算或可复现的场景、数据和预期，再交有权人员确认。"
      ],
      "nextStep": "确认本条的范围、例外与维护责任人，并制作正常、边界和反例考题。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "本轮未重跑该规则的业务验证；尚未关联到覆盖本条完整范围的考题，不把代码存在当作验证通过。"
    },
    "lot-quality": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有待检、冻结、到期与批次分配顺序的正常及反例考题；这只能证明所列工程范围已具备考题。",
      "scenarios": [
        {
          "title": "FR020 FEFO checks expiry/status/time/quantity together, excludes frozen,pending,rejected and over-occupied",
          "line": 20,
          "path": "src/lib/material-allocation.test.mjs",
          "scope": "质量、时间、效期与余额同时满足才进入批次分配。",
          "sha256": "636d0508f5aeab7508af7ef7941620d3c89b05dad23e56e4777e933005dc196a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/material-allocation.test.mjs#L20",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "fefo": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有待检、冻结、到期与批次分配顺序的正常及反例考题；这只能证明所列工程范围已具备考题。",
      "scenarios": [
        {
          "title": "FR020 FEFO checks expiry/status/time/quantity together, excludes frozen,pending,rejected and over-occupied",
          "line": 20,
          "path": "src/lib/material-allocation.test.mjs",
          "scope": "质量、时间、效期与余额同时满足才进入批次分配。",
          "sha256": "636d0508f5aeab7508af7ef7941620d3c89b05dad23e56e4777e933005dc196a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/material-allocation.test.mjs#L20",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "expected-supply": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有到货不等于可用、延期与显式条件供给的工程考题，能核对等待及来源数量边界。",
      "scenarios": [
        {
          "title": "valid fields and references accepted; arrival alone does not permit use",
          "line": 9,
          "path": "src/lib/expected-supply.test.mjs",
          "scope": "到货本身不构成可用，仍需满足放行条件。",
          "sha256": "826de3ad32133a12db7c5c1325e6beda541c5e46609d4f99a1fa8aedca61ba19",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/expected-supply.test.mjs#L9",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "FR020 expected supply is explicit, conditional, delayed, qualified, FEFO and capped by use and supply",
          "line": 38,
          "path": "src/lib/material-allocation.test.mjs",
          "scope": "预计供给保留条件、延迟、质量和分配上限。",
          "sha256": "636d0508f5aeab7508af7ef7941620d3c89b05dad23e56e4777e933005dc196a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/material-allocation.test.mjs#L38",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "storage-conditions": {
      "level": "L1",
      "label": "L1 候选 · 定义清楚",
      "provisional": true,
      "summary": "环境、卫生、库位状态与容量已归纳清楚，但尚未定位同时验证这些条件的业务场景。",
      "scenarios": [],
      "gaps": [
        "补充合适与不合适环境、卫生隔离、库位停用及异单位容量的考题，不能只凭字段可保存升级。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "先补齐可手算或可复现的场景、数据和预期，再交有权人员确认。"
      ],
      "nextStep": "确认本条的范围、例外与维护责任人，并制作正常、边界和反例考题。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "本轮未重跑该规则的业务验证；尚未关联到覆盖本条完整范围的考题，不把代码存在当作验证通过。"
    },
    "purchase-selection": {
      "level": "L1",
      "label": "L1 候选 · 定义清楚",
      "provisional": true,
      "summary": "采购优先级、供货关系和导期已经说明；供货日历、供应上限及切换仍含预留口径，不能视为全部可验证。",
      "scenarios": [],
      "gaps": [
        "确认已采用与预留的边界，再为供应商并列、切换后导期和数量条件分别编题。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "先补齐可手算或可复现的场景、数据和预期，再交有权人员确认。"
      ],
      "nextStep": "确认本条的范围、例外与维护责任人，并制作正常、边界和反例考题。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "本轮未重跑该规则的业务验证；尚未关联到覆盖本条完整范围的考题，不把代码存在当作验证通过。"
    },
    "purchase-rounding": {
      "level": "L1",
      "label": "L1 候选 · 定义清楚",
      "provisional": true,
      "summary": "净缺口、起订量与倍数的关系已经定义；尚未定位一套覆盖起订、倍数、单位与建议合并边界的独立考题。",
      "scenarios": [],
      "gaps": [
        "用可手算的缺口小于起订量、刚好整倍及多来源合并例子确认预期。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "先补齐可手算或可复现的场景、数据和预期，再交有权人员确认。"
      ],
      "nextStep": "确认本条的范围、例外与维护责任人，并制作正常、边界和反例考题。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "本轮未重跑该规则的业务验证；尚未关联到覆盖本条完整范围的考题，不把代码存在当作验证通过。"
    },
    "material-transaction": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有缺料拒绝提交、重复提交幂等和过期候选不能覆盖余额的反例。",
      "scenarios": [
        {
          "title": "FR020 shortage commit rejected, repeat commit idempotent and stale candidate cannot overwrite later allocations",
          "line": 56,
          "path": "src/lib/material-allocation.test.mjs",
          "scope": "缺料不提交、重试不重复耗料、过期事务不覆盖新分配。",
          "sha256": "636d0508f5aeab7508af7ef7941620d3c89b05dad23e56e4777e933005dc196a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/material-allocation.test.mjs#L56",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "material-balance": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有按来源净算和不重复扣供给的工程考题，但连续结转的跨入口口径仍需确认。",
      "scenarios": [
        {
          "title": "pending nets time-qualified supply once, excludes unconfirmed plans and preserves other demands reservations",
          "line": 8,
          "path": "qa/material-indicators.test.mjs",
          "scope": "有效供给只抵扣一次，保留其他需求的占用。",
          "sha256": "e25d6939c5c5c1b674e124a0474f681da0e9271cbacb5ccb819b22c22f1f6f1d",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/material-indicators.test.mjs#L8",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "route-order": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有路线顺序、缺少关联和循环路线的考题，能用明确输入说明哪些路线不合法。",
      "scenarios": [
        {
          "title": "FR-004 validates missing, duplicate, dangling, and cyclic route configuration",
          "line": 20,
          "path": "src/lib/process-config.test.mjs",
          "scope": "检查缺失、重复、悬空和循环路线。",
          "sha256": "b459e98c11bda551fb329a77eee7c5930efbcbef0f4603e24ed0ab27b8a7ddb2",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/process-config.test.mjs#L20",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "processing-duration": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有固定热加工与包装速率的算例，能检查尾批不会无依据缩短固定程序。",
      "scenarios": [
        {
          "title": "PACK01 merged order work rounds 606 bags once to 610, target/rate=60min, actual tail input and fixed heat remain",
          "line": 14,
          "path": "qa/pack-batch.test.mjs",
          "scope": "合并包装按一次作业取整，包装工时与固定热加工分别计算。",
          "sha256": "070515666815c7c220d8082b3128cb7b389946e649029b38503d8910ef1b729a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/pack-batch.test.mjs#L14",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "FR021 AC13 500kg input splits into250+250; quantities identities, immutable source and fixed duration",
          "line": 11,
          "path": "qa/production-batches.test.mjs",
          "scope": "拆批后保留数量、来源与固定历时。",
          "sha256": "9cc234a25b6911e75f021b0a0dcd3a246f60fc638619bd4044ca82ff8857aa12",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/production-batches.test.mjs#L11",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "waiting-limit": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有最大等待、恰好边界及超限反例，能够验证工序衔接不是只看前序完成。",
      "scenarios": [
        {
          "title": "B4-04 oracle rejects candidate 30min wait; exact10 legal and 11 illegal",
          "line": 38,
          "path": "src/lib/process-cooling.test.mjs",
          "scope": "等待10分钟合法，11分钟超限，检查器拒绝错误候选。",
          "sha256": "3ea79b9066ac979e5e3757b22e719094700bc6d22a5f12c0bde40931e7781d1d",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/process-cooling.test.mjs#L38",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "continuous-processing": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有不允许跨停工拆段的反例；设备连续加工与人员参与分离的范围还需对应具体方式。",
      "scenarios": [
        {
          "title": "factory off, continuous no splitting, bad/unknown times and references are never passes",
          "line": 14,
          "path": "qa/issue6-calendar.test.mjs",
          "scope": "停工、连续不可拆段及未知时刻不能误判通过。",
          "sha256": "dd96a2bb588d12ce285c8fbdde0a8f2ed85b6071ea45ccaf97a6921125b7de84",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/issue6-calendar.test.mjs#L14",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "cleaning-direction": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有实际前序变化不能破坏后续有向清洗的回归考题，尚不能代替全部矩阵的业务确认。",
      "scenarios": [
        {
          "title": "inserting an earlier product cannot invalidate an already reserved successor cleaning direction",
          "line": 12,
          "path": "qa/minute-runtime-regression.test.mjs",
          "scope": "插入更早任务时，后续已保留清洗方向仍然合法。",
          "sha256": "cad8f6a1d1fbbeca8f2bc629ba93a5500ac9b9fce8757b6da22d221bf4a6b9f6",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/minute-runtime-regression.test.mjs#L12",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "batch-capacity": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有装载边界、尾批、程序不兼容和禁止超产的明确考题，场景可以定位到具体数据与断言。",
      "scenarios": [
        {
          "title": "FR021 exact capacity boundary and just-over boundary do not disappear in tolerance",
          "line": 20,
          "path": "qa/production-batches.test.mjs",
          "scope": "检查恰好容量及刚超过容量的边界。",
          "sha256": "9cc234a25b6911e75f021b0a0dcd3a246f60fc638619bd4044ca82ff8857aa12",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/production-batches.test.mjs#L20",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "FR021 different product, recipe, route or program cannot combine; missing semantics block explicitly",
          "line": 36,
          "path": "qa/production-batches.test.mjs",
          "scope": "不同产品、配方、路线或程序不能合并。",
          "sha256": "9cc234a25b6911e75f021b0a0dcd3a246f60fc638619bd4044ca82ff8857aa12",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/production-batches.test.mjs#L36",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "batch-compatibility": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有装载边界、尾批、程序不兼容和禁止超产的明确考题，场景可以定位到具体数据与断言。",
      "scenarios": [
        {
          "title": "FR021 exact capacity boundary and just-over boundary do not disappear in tolerance",
          "line": 20,
          "path": "qa/production-batches.test.mjs",
          "scope": "检查恰好容量及刚超过容量的边界。",
          "sha256": "9cc234a25b6911e75f021b0a0dcd3a246f60fc638619bd4044ca82ff8857aa12",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/production-batches.test.mjs#L20",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "FR021 different product, recipe, route or program cannot combine; missing semantics block explicitly",
          "line": 36,
          "path": "qa/production-batches.test.mjs",
          "scope": "不同产品、配方、路线或程序不能合并。",
          "sha256": "9cc234a25b6911e75f021b0a0dcd3a246f60fc638619bd4044ca82ff8857aa12",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/production-batches.test.mjs#L36",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "packaging-unit": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有同一作业只取整一次、真实分开作业各自取整的对照考题。",
      "scenarios": [
        {
          "title": "PACK01 merged order work rounds 606 bags once to 610, target/rate=60min, actual tail input and fixed heat remain",
          "line": 14,
          "path": "qa/pack-batch.test.mjs",
          "scope": "合并包装606袋一次取整到610袋。",
          "sha256": "070515666815c7c220d8082b3128cb7b389946e649029b38503d8910ef1b729a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/pack-batch.test.mjs#L14",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "PACK02 explicit separate work rounds each actual work, 310+310=620, 30min each and no shared remainder",
          "line": 20,
          "path": "qa/pack-batch.test.mjs",
          "scope": "真实分开作业分别取整，不共享余数。",
          "sha256": "070515666815c7c220d8082b3128cb7b389946e649029b38503d8910ef1b729a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/pack-batch.test.mjs#L20",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "equipment-binding": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有工序适用设备和错误引用的检查场景；旧资源映射及阶段绑定仍需按各自范围确认。",
      "scenarios": [
        {
          "title": "FR-005 validates unique machine identifiers and supported operation applicability",
          "line": 58,
          "path": "src/lib/process-config.test.mjs",
          "scope": "核对设备编号唯一及对应工序适用关系。",
          "sha256": "b459e98c11bda551fb329a77eee7c5930efbcbef0f4603e24ed0ab27b8a7ddb2",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/process-config.test.mjs#L58",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "exclusive-resource": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有设备重叠、半开区间和工序顺序的独立反例，检查器可以识别故意构造的错误安排。",
      "scenarios": [
        {
          "title": "reports multiple lines, machine overlaps, and early successors as problems",
          "line": 23,
          "path": "src/lib/independent-verification.test.mjs",
          "scope": "独立检查器对多线、设备重叠和过早后序报警。",
          "sha256": "6a4d9f8a74f500025c8b694c3e871d08e0e9a2f6e8c4590969c6c9ef88199ff4",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/independent-verification.test.mjs#L23",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "要达到L3还需把本条适用范围及反例验证纳入逐次变更的自动回归证明。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "shared-space": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有共享重量超容量、延迟释放和区间峰值的考题；非生产日持续占位仍需补齐对应范围。",
      "scenarios": [
        {
          "title": "FR022 cooling 600+600 cannot share1000kg; full delayed release shifts the other task",
          "line": 29,
          "path": "qa/joint-resources.test.mjs",
          "scope": "两批各600kg不能同时占用1000kg冷却空间。",
          "sha256": "6d37544e977359c249c72d6e6227a3951db5acc9df0311a60b85c94314fb9505",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/joint-resources.test.mjs#L29",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "tool-occupation": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有工装取得、延迟归还和恰好释放边界的明确考题。",
      "scenarios": [
        {
          "title": "FR022 one set covers before acquisition and 10-minute delayed release with exact touching",
          "line": 24,
          "path": "qa/joint-resources.test.mjs",
          "scope": "加工前取得与加工后延迟归还都计入占用。",
          "sha256": "6d37544e977359c249c72d6e6227a3951db5acc9df0311a60b85c94314fb9505",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/joint-resources.test.mjs#L24",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "entity tool key permits one pool with several tools and rejects a duplicate physical tool",
          "line": 16,
          "path": "qa/parameter-business-binding.test.mjs",
          "scope": "同一物理池允许多个工具引用，但拒绝重复物理工具。",
          "sha256": "5a8cb35cd06eb4f9156c304cba54a65df99e5c9851d43022be6ac98ac1221b8d",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/parameter-business-binding.test.mjs#L16",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "labor-pool": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有多个技能组不能扩大同一物理人员池的反例，能够核对物理人数与资格人数的区别。",
      "scenarios": [
        {
          "title": "multiple skills in same physical pool do not increase people",
          "line": 13,
          "path": "qa/b08-test-core.test.mjs",
          "scope": "同一物理池有多种技能也不会增加人数。",
          "sha256": "e2ff6c253fce103c957747570b25b20915d665313e80234099f8c0375df2f1a0",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/b08-test-core.test.mjs#L13",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "labor-skill": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有有向替代、禁止反向或传递以及同池岗位来源的场景。",
      "scenarios": [
        {
          "title": "personnel phase vs retained full interval, shared skill capacity, directional disabled override and no transitivity",
          "line": 19,
          "path": "qa/dec0203.test.mjs",
          "scope": "人员资格替代不自动反向、传递，参与时段与整段占用分别核对。",
          "sha256": "9a80624c0cdf94d05b2055355ac9b3d1ca1878d11772f59fab427051c8e1687b",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/dec0203.test.mjs#L19",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "labor-windows": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有多参与窗口、窗口重叠不重复计人及班次边界的具体考题。",
      "scenarios": [
        {
          "title": "multiple personnel windows release gap, overlapping named windows not double-counted and shift boundary",
          "line": 30,
          "path": "qa/dec0203.test.mjs",
          "scope": "多窗口释放间隙，重叠窗口不重复计数，并检查班次边界。",
          "sha256": "9a80624c0cdf94d05b2055355ac9b3d1ca1878d11772f59fab427051c8e1687b",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/dec0203.test.mjs#L30",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "daily-capacity": {
      "level": "L1",
      "label": "L1 候选 · 定义清楚",
      "provisional": true,
      "summary": "已区分理论产能、班次折算和实际可排能力；尚未关联覆盖所有共享预算及产品单位的业务考题。",
      "scenarios": [],
      "gaps": [
        "先确认按产品的单位资源耗用与共享预算，再制作可手算产能和实际排程差异的考题。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "先补齐可手算或可复现的场景、数据和预期，再交有权人员确认。"
      ],
      "nextStep": "确认本条的范围、例外与维护责任人，并制作正常、边界和反例考题。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "本轮未重跑该规则的业务验证；尚未关联到覆盖本条完整范围的考题，不把代码存在当作验证通过。"
    },
    "factory-calendar": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有停工、继承、日历未知以及冻结结果检查的考题，但内置默认值仍须由对应工厂确认。",
      "scenarios": [
        {
          "title": "unique factory inheritance allowed; ambiguous inheritance is rejected",
          "line": 18,
          "path": "qa/issue6-calendar.test.mjs",
          "scope": "唯一继承可用，多义继承拒绝。",
          "sha256": "dd96a2bb588d12ce285c8fbdde0a8f2ed85b6071ea45ccaf97a6921125b7de84",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/issue6-calendar.test.mjs#L18",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "factory off, continuous no splitting, bad/unknown times and references are never passes",
          "line": 14,
          "path": "qa/issue6-calendar.test.mjs",
          "scope": "停工和未知日历条件不能直接通过。",
          "sha256": "dd96a2bb588d12ce285c8fbdde0a8f2ed85b6071ea45ccaf97a6921125b7de84",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/issue6-calendar.test.mjs#L14",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "downtime": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有日历与停机约束的工程检查；尚未将本条的未来故障可知时刻和重叠事件合并全部绑定到考题。",
      "scenarios": [
        {
          "title": "fixed 14 invalid, 15 legal, half open and real geometry with frozen input only",
          "line": 9,
          "path": "qa/issue6-calendar.test.mjs",
          "scope": "核对冻结日历内恰好可用与不可用时段。",
          "sha256": "dd96a2bb588d12ce285c8fbdde0a8f2ed85b6071ea45ccaf97a6921125b7de84",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/issue6-calendar.test.mjs#L9",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "补充运行当时尚未知故障、重叠停机只扣一次的业务确认场景。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "day-minute-boundary": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有精确分钟效期与放行边界的场景，日内时点缺失时的处理仍需按当前模型确认。",
      "scenarios": [
        {
          "title": "configured expiry has exact next-day08:00 boundary; no date truncation, locale or silent rounding",
          "line": 26,
          "path": "qa/b15-lossless.test.mjs",
          "scope": "到期边界精确保留到次日08:00，不截成日期。",
          "sha256": "c55f2dce421233c66eccf68f8cd337729cb0618037bc15a282d7883ab257ed54",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/b15-lossless.test.mjs#L26",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "IN22 explicit occupancy, half-open release/expiry, quality, clamp and no new reservations",
          "line": 12,
          "path": "qa/input-data-upgrade-supply-core.test.mjs",
          "scope": "核对半开释放与效期、质量、占用且不新增预留。",
          "sha256": "aa86572963df96364128a6dc3314ddd76b39476c1f390a2a916a26a776e745ce",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/input-data-upgrade-supply-core.test.mjs#L12",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "execution-facts": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有保留实际完成、耗料及原始占用区间的考题，重排不能把事实清零。",
      "scenarios": [
        {
          "title": "FR012 completed retains actual0..30 and does not repeat its work or consumption",
          "line": 20,
          "path": "qa/execution-facts.test.mjs",
          "scope": "已完成的原始区间、工作和耗料不重复计算。",
          "sha256": "1c369d8cda41a318b4f5f5683c174d2f210cde4a6ee97d8dbdd5e0fafc325430",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/execution-facts.test.mjs#L20",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "protected execution facts retain original interval; calendar checks saved remaining plan without mutation",
          "line": 25,
          "path": "qa/issue6-calendar.test.mjs",
          "scope": "受保护事实保留原区间，剩余计划按冻结日历检查。",
          "sha256": "dd96a2bb588d12ce285c8fbdde0a8f2ed85b6071ea45ccaf97a6921125b7de84",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/issue6-calendar.test.mjs#L25",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "protection-locks": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有保留实际完成、耗料及原始占用区间的考题，重排不能把事实清零。",
      "scenarios": [
        {
          "title": "FR012 completed retains actual0..30 and does not repeat its work or consumption",
          "line": 20,
          "path": "qa/execution-facts.test.mjs",
          "scope": "已完成的原始区间、工作和耗料不重复计算。",
          "sha256": "1c369d8cda41a318b4f5f5683c174d2f210cde4a6ee97d8dbdd5e0fafc325430",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/execution-facts.test.mjs#L20",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "protected execution facts retain original interval; calendar checks saved remaining plan without mutation",
          "line": 25,
          "path": "qa/issue6-calendar.test.mjs",
          "scope": "受保护事实保留原区间，剩余计划按冻结日历检查。",
          "sha256": "dd96a2bb588d12ce285c8fbdde0a8f2ed85b6071ea45ccaf97a6921125b7de84",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/issue6-calendar.test.mjs#L25",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "urgent-source": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有插单原始来源、冻结输入及历史分配保护的工程考题。",
      "scenarios": [
        {
          "title": "UO-10/18 preserve completed facts, delivery quantity and historical allocations",
          "line": 58,
          "path": "qa/urgent-order.test.mjs",
          "scope": "保留已完成事实、交付数量和历史分配。",
          "sha256": "804a0df70e950465a73fc1c9cb2a6927caacda4dcfda9c8545f9293b10bb483a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/urgent-order.test.mjs#L58",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "trial-rollback": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有取消和失败只释放本次运行资源的场景，保留批次及实际事实。",
      "scenarios": [
        {
          "title": "UO-15 cancellation, timeout and failure release only this run and retain batches",
          "line": 90,
          "path": "qa/urgent-order.test.mjs",
          "scope": "取消、超时和失败仅释放本轮资源，不抹去批次。",
          "sha256": "804a0df70e950465a73fc1c9cb2a6927caacda4dcfda9c8545f9293b10bb483a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/urgent-order.test.mjs#L90",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "plan-confirmation": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有确认生命周期、部分任务与缺独立复核时拒绝的明确考题，但模拟确认不等于现场放行。",
      "scenarios": [
        {
          "title": "FR030 missing independent verification and minimal unchecked enabled rules fail closed",
          "line": 62,
          "path": "qa/confirmation.test.mjs",
          "scope": "缺独立复核或存在未检查启用规则时拒绝确认。",
          "sha256": "60fbb55b8df9858678ac55b3ddd64037f120ab5f476c274a6e5d2726a5463862",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/confirmation.test.mjs#L62",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "FR030 explicit partial task list, quantities and reasons required from both actors",
          "line": 67,
          "path": "qa/confirmation.test.mjs",
          "scope": "部分采用须有明确任务、数量和原因。",
          "sha256": "60fbb55b8df9858678ac55b3ddd64037f120ab5f476c274a6e5d2726a5463862",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/confirmation.test.mjs#L67",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "daily-close": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有日结确认、次日失败原子性和月末边界的工程场景，仍限模拟日模型。",
      "scenarios": [
        {
          "title": "DI09/11 required confirmations, failed-next-day atomic input, 11.30 boundary and immutable source",
          "line": 24,
          "path": "qa/daily-domain.test.mjs",
          "scope": "必要确认、失败时不部分写入，月末边界及来源保持不变。",
          "sha256": "902b57a87e5ab384fa3bce0e0c86519bd3485505e02101be0dba06a60c911e52",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/daily-domain.test.mjs#L24",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "comparison-scope": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有冻结选择、版本改变后重新就绪及不同条件不能视为公平比较的考题。",
      "scenarios": [
        {
          "title": "SOL24 different/missing conditions are not called a fair comparison",
          "line": 45,
          "path": "qa/solver-choice.test.mjs",
          "scope": "条件不同或缺失时不称为公平比较。",
          "sha256": "2acf7fe29d78c403b1930084105bcc31fe71bda7593ef27ab1764d7feb30871c",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/solver-choice.test.mjs#L45",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "strategies use one frozen selection, verify each, deduplicate and save only the chosen plan",
          "line": 200,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "不同策略按同一冻结输入比较。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L200",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "rule-activation": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有必要约束不能关闭、未知能力不能假启用以及生效时点的反例。",
      "scenarios": [
        {
          "title": "necessary constraints cannot be deleted, disabled, narrowed or deferred",
          "line": 14,
          "path": "src/lib/business-rules.test.mjs",
          "scope": "必要规则不能删除、关闭、缩窄或延后。",
          "sha256": "2f69b978276b3ec8fe12796facfe2eadbce298780040189f7ce01ff23a2f5f8f",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/business-rules.test.mjs#L14",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "activation requires data and parameter schema; future unsupported stays rejected",
          "line": 25,
          "path": "src/lib/business-rules.test.mjs",
          "scope": "启用要求数据和参数齐全，未来未支持能力保持拒绝。",
          "sha256": "2f69b978276b3ec8fe12796facfe2eadbce298780040189f7ce01ff23a2f5f8f",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/business-rules.test.mjs#L25",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "parameter-precedence": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有来源继承、显式零、清除和半开有效期的考题，但不能据此推广为所有领域的统一继承链。",
      "scenarios": [
        {
          "title": "PCU08/09/12: explicit trial uses same fields; zero overrides shared, clear restores inheritance, other trial rejected",
          "line": 27,
          "path": "qa/parameter-ui-core.test.mjs",
          "scope": "试算零覆盖共享值，清除后恢复继承。",
          "sha256": "52307ae9b4ec3c072fa196f229fca4c3fadc41f95c41529e30769874a19dd71b",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/parameter-ui-core.test.mjs#L27",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "indexed three-way matching retains B inheritance, exact P/EDIT scope and half-open boundaries",
          "line": 13,
          "path": "qa/parameter-layer-index.test.mjs",
          "scope": "区分业务、参数及手工来源并保留半开边界。",
          "sha256": "f09fb6e63d8e192dfaf168c827006a4ff89df978ee99cbeb21d587ae604d68d3",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/parameter-layer-index.test.mjs#L13",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "frozen-provenance": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有历史版本与冻结运行不读取最新值、被篡改来源不能返回空成功的反例。",
      "scenarios": [
        {
          "title": "explicit historical version and frozen run never read latest or mutate authority",
          "line": 16,
          "path": "qa/workbook-query-report-context.test.mjs",
          "scope": "历史版本与冻结运行保持自己的来源。",
          "sha256": "1b39a71781f36166ca652115e12a0797907d665b6e3d9f3315793a5ed41a87ba",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-query-report-context.test.mjs#L16",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "fingerprint, input, result, parameters and selection corruption cannot silently return empty success",
          "line": 37,
          "path": "qa/workbook-query-report-context.test.mjs",
          "scope": "来源、输入、结果或参数损坏时明确拒绝。",
          "sha256": "1b39a71781f36166ca652115e12a0797907d665b6e3d9f3315793a5ed41a87ba",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-query-report-context.test.mjs#L37",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "input-validity": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有主数据必填、重复编号、非法数值和悬空引用的考题，仍需按实际采用能力确定必需项。",
      "scenarios": [
        {
          "title": "FR-002 reports required fields, duplicate codes, and invalid numeric configuration",
          "line": 13,
          "path": "src/lib/master-data.test.mjs",
          "scope": "核对必填、重复编号和非法数量。",
          "sha256": "8d7a81072d02aaa46cf0cf7a11985822799478f0deee81ea31047dac950293ad",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/master-data.test.mjs#L13",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "import-atomicity": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有原子提交、重试和过期预览冲突的考题；新分钟版本能力仍需按实际支持范围复核。",
      "scenarios": [
        {
          "title": "UO-05/06/19 atomic commit, retry and concurrent stale preview",
          "line": 31,
          "path": "qa/urgent-order.test.mjs",
          "scope": "整批提交、重试与并发过期预览不会静默重复写入。",
          "sha256": "804a0df70e950465a73fc1c9cb2a6927caacda4dcfda9c8545f9293b10bb483a",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/urgent-order.test.mjs#L31",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "source-reference-tables": {
      "level": "L1",
      "label": "L1 候选 · 定义清楚",
      "provisional": true,
      "summary": "已区分业务输入、说明与参考结果的性质，但尚未定位覆盖全部参考工作表不进入供需的独立考题。",
      "scenarios": [],
      "gaps": [
        "为说明、索引、参考结果和实际业务输入制作混合文件，确认哪些参与计算、哪些只供阅读。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "先补齐可手算或可复现的场景、数据和预期，再交有权人员确认。"
      ],
      "nextStep": "确认本条的范围、例外与维护责任人，并制作正常、边界和反例考题。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "本轮未重跑该规则的业务验证；尚未关联到覆盖本条完整范围的考题，不把代码存在当作验证通过。"
    },
    "access-records": {
      "level": "L1",
      "label": "L1 候选 · 定义清楚",
      "provisional": true,
      "summary": "身份和操作记录已有局部工程检查，但本条还包含共享审批及外部系统授权边界，尚未形成完整考题。",
      "scenarios": [],
      "gaps": [
        "分别确认应用业务身份、主管批准与真实外部接口授权的范围，不能用一次登录测试证明全部业务授权。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "先补齐可手算或可复现的场景、数据和预期，再交有权人员确认。"
      ],
      "nextStep": "确认本条的范围、例外与维护责任人，并制作正常、边界和反例考题。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "本轮未重跑该规则的业务验证；尚未关联到覆盖本条完整范围的考题，不把代码存在当作验证通过。"
    },
    "report-boundary": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有全选、分页、冻结查询及导出一致的考题，显示操作不改变真实需求的部分边界可核对。",
      "scenarios": [
        {
          "title": "global candidate search-all exceeds page, preserves hidden selection, toggles and rejects stale ALL",
          "line": 115,
          "path": "qa/query-reports.test.mjs",
          "scope": "跨页选择保留隐藏选项，并拒绝过期选择。",
          "sha256": "04a1244c2c400c9db4ba6b2da080ba45b610aa3f07f4ad769a993da602823e46",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/query-reports.test.mjs#L115",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "filtered CSV matches rows and preserves fields, plan, revision, units/time and Chinese simulation labels",
          "line": 41,
          "path": "src/lib/data-query.test.mjs",
          "scope": "导出与筛选行一致，保留版本、单位和日期信息。",
          "sha256": "f01ee1d6aca60439d58ed1eee31b91e2f0ab870d2ce15e6b27d0b09b72eaaca5",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/src/lib/data-query.test.mjs#L41",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "simulation-events": {
      "level": "L1",
      "label": "L1 候选 · 定义清楚",
      "provisional": true,
      "summary": "已区分风险参数、随机种子和实际事件，但尚未定位本条完整的重复回放与禁止偷看未来的独立考题。",
      "scenarios": [],
      "gaps": [
        "确认实际启用的模拟范围，再用相同种子重放、未来事件隔离与明确需求不随机改写的场景验证。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "先补齐可手算或可复现的场景、数据和预期，再交有权人员确认。"
      ],
      "nextStep": "确认本条的范围、例外与维护责任人，并制作正常、边界和反例考题。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "本轮未重跑该规则的业务验证；尚未关联到覆盖本条完整范围的考题，不把代码存在当作验证通过。"
    },
    "strategy-default": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有缺省才使用基础求解、显式非法选择不回退的工程反例。",
      "scenarios": [
        {
          "title": "SOL01/03/04 omitted choice alone defaults basic; malformed explicit values never fall back",
          "line": 8,
          "path": "qa/solver-choice.test.mjs",
          "scope": "仅未填写时采用基础方法，错误显式值拒绝。",
          "sha256": "2acf7fe29d78c403b1930084105bcc31fe71bda7593ef27ab1764d7feb30871c",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/solver-choice.test.mjs#L8",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "strategy-greedy": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有不同排序策略使用同一冻结选择、逐个检查并只保存选定计划的共同场景，尚非所有排序边界的穷尽证明。",
      "scenarios": [
        {
          "title": "strategies use one frozen selection, verify each, deduplicate and save only the chosen plan",
          "line": 200,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "不同策略按同一需求范围试排、去重并保存所选方案。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L200",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "还应把本策略的并列顺序、失败撤销或同品不等于合批等特有边界单独纳入业务考题。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "strategy-edd": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有不同排序策略使用同一冻结选择、逐个检查并只保存选定计划的共同场景，尚非所有排序边界的穷尽证明。",
      "scenarios": [
        {
          "title": "strategies use one frozen selection, verify each, deduplicate and save only the chosen plan",
          "line": 200,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "不同策略按同一需求范围试排、去重并保存所选方案。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L200",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "还应把本策略的并列顺序、失败撤销或同品不等于合批等特有边界单独纳入业务考题。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "strategy-same-product": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有不同排序策略使用同一冻结选择、逐个检查并只保存选定计划的共同场景，尚非所有排序边界的穷尽证明。",
      "scenarios": [
        {
          "title": "strategies use one frozen selection, verify each, deduplicate and save only the chosen plan",
          "line": 200,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "不同策略按同一需求范围试排、去重并保存所选方案。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L200",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "还应把本策略的并列顺序、失败撤销或同品不等于合批等特有边界单独纳入业务考题。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "strategy-annealing": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有对照权重和最低覆盖门槛的搜索考题，返回结果与独立预期方案比较。",
      "scenarios": [
        {
          "title": "single objectives and user weights change both the recommendation and the search incumbent",
          "line": 110,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "分别用退火和禁忌搜索核对不同权重下的预期胜出方案。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L110",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "还需补足降温、暂时变差、禁忌期限及破禁条件的定向边界，不能把共同场景当成全覆盖。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "strategy-tabu": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有对照权重和最低覆盖门槛的搜索考题，返回结果与独立预期方案比较。",
      "scenarios": [
        {
          "title": "single objectives and user weights change both the recommendation and the search incumbent",
          "line": 110,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "分别用退火和禁忌搜索核对不同权重下的预期胜出方案。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L110",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "还需补足降温、暂时变差、禁忌期限及破禁条件的定向边界，不能把共同场景当成全覆盖。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "strategy-backfill": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有后续班次补排与保护原任务的具体场景。",
      "scenarios": [
        {
          "title": "minute backfill moves an entire order to a later shift and keeps the original tasks",
          "line": 315,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "整单补入后续班次，原任务仍保留。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L315",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "extended minute windows retry the backlog after earlier dates fail, without displacing scheduled work",
          "line": 329,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "扩大分钟窗口后重试积压需求，不挤掉已排任务。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L329",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "strategy-merge-edd": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有需求共享固定加工、逐单交付与合批失败回退的考题。",
      "scenarios": [
        {
          "title": "eligible demands share fixed work while retaining separate delivery and quantities",
          "line": 412,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "合批保留每笔交付与数量。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L412",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "a shared batch keeps individual transit dates and falls back when one order exceeds the limit",
          "line": 437,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "各单运输日期独立，一单超限时回退。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L437",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "objective-comparison": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有单目标、权重和最低覆盖门槛改变推荐结果的对照算例，预期不是从本次结果反抄。",
      "scenarios": [
        {
          "title": "single objectives and user weights change both the recommendation and the search incumbent",
          "line": 110,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "给定两份已知方案，改变目标或覆盖门槛后核对预期选择。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L110",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "algorithm-minimum-first": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有单目标、权重和最低覆盖门槛改变推荐结果的对照算例，预期不是从本次结果反抄。",
      "scenarios": [
        {
          "title": "single objectives and user weights change both the recommendation and the search incumbent",
          "line": 110,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "给定两份已知方案，改变目标或覆盖门槛后核对预期选择。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L110",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "algorithm-weighted-score": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有单目标、权重和最低覆盖门槛改变推荐结果的对照算例，预期不是从本次结果反抄。",
      "scenarios": [
        {
          "title": "single objectives and user weights change both the recommendation and the search incumbent",
          "line": 110,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "给定两份已知方案，改变目标或覆盖门槛后核对预期选择。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L110",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "algorithm-lexicographic": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有覆盖指标、未排重量与生成任务编号的考题，能核对部分逐项比较及稳定性语义。",
      "scenarios": [
        {
          "title": "metrics preserve coverage, ignore generated task IDs and report unavailable day cleaning",
          "line": 284,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "按业务身份比较安排，不因生成编号变化误计变动，并检查覆盖排序。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L284",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "逐项比较的所有并列、容差与拆批组合还需逐项确认，不能把一个算例当作全部组合都已守住。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "algorithm-stability": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有覆盖指标、未排重量与生成任务编号的考题，能核对部分逐项比较及稳定性语义。",
      "scenarios": [
        {
          "title": "metrics preserve coverage, ignore generated task IDs and report unavailable day cleaning",
          "line": 284,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "按业务身份比较安排，不因生成编号变化误计变动，并检查覆盖排序。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L284",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "逐项比较的所有并列、容差与拆批组合还需逐项确认，不能把一个算例当作全部组合都已守住。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "algorithm-on-time": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有准时目标对未排需求计损的算例，但未排与迟交共同出现的完整组合仍需单独确认。",
      "scenarios": [
        {
          "title": "single objectives and user weights change both the recommendation and the search incumbent",
          "line": 110,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "按准时目标比较全排与少排一笔的已知方案。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L110",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "补充同时存在未排和迟交的手算考题，确认使用需求笔数而不是重量或仅已排分母。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "algorithm-valid-start": {
      "level": "L1",
      "label": "L1 候选 · 定义清楚",
      "provisional": true,
      "summary": "初始方案无效就结束、少于两笔不交换的逻辑已说明；尚未定位专门覆盖这两个出口的工程考题。",
      "scenarios": [],
      "gaps": [
        "分别构造初始检查失败、零笔、一笔和两笔需求，确认返回原因及是否继续搜索。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "先补齐可手算或可复现的场景、数据和预期，再交有权人员确认。"
      ],
      "nextStep": "确认本条的范围、例外与维护责任人，并制作正常、边界和反例考题。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "本轮未重跑该规则的业务验证；尚未关联到覆盖本条完整范围的考题，不把代码存在当作验证通过。"
    },
    "algorithm-best-incumbent": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有搜索按目标返回预期胜出方案的考题，但还需要主动走入较差邻居再停机的定向反例。",
      "scenarios": [
        {
          "title": "single objectives and user weights change both the recommendation and the search incumbent",
          "line": 110,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "搜索结果与预先给出的目标胜出方案对照。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L110",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "补充最后一次探索更差且预算结束的场景，确认交回最好记录，而不是最后探索位置。",
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "algorithm-fixed-comparison": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有冻结需求集合及分母保持一致的集成场景，但漏单、改量和改交期应进一步逐种确认。",
      "scenarios": [
        {
          "title": "strategies use one frozen selection, verify each, deduplicate and save only the chosen plan",
          "line": 200,
          "path": "qa/workbook-optimization.test.mjs",
          "scope": "每个策略保留同一冻结选择及经过核对的结果。",
          "sha256": "5e66a1d55592634a92b0c92ba8023a3fc619fb1b39c82e255b11e43fca574a27",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-optimization.test.mjs#L200",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "search-budget": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有求解预算来源与检查预留的反例，但候选搜索次数、超时和取消组合仍需完整关联。",
      "scenarios": [
        {
          "title": "SOL24 budget must have a source and reserves and may only be shortened",
          "line": 13,
          "path": "qa/solver-choice.test.mjs",
          "scope": "预算必须有来源和预留，只能在声明条件下缩短。",
          "sha256": "2acf7fe29d78c403b1930084105bcc31fe71bda7593ef27ab1764d7feb30871c",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/solver-choice.test.mjs#L13",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "solver-model": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有物料不足、资源约束及返回方案独立检查的考题；求解能力仍限声明模型，不自动覆盖全厂现实。",
      "scenarios": [
        {
          "title": "SOL07/09/11/12 independent manual witness has 17 minutes, joint crew, tool tail and 10kg mass",
          "line": 57,
          "path": "qa/solver-choice.test.mjs",
          "scope": "独立构造分钟、人员、工装尾段和物料守恒见证。",
          "sha256": "2acf7fe29d78c403b1930084105bcc31fe71bda7593ef27ab1764d7feb30871c",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/solver-choice.test.mjs#L57",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "SOL19 independent checker vetoes solver-shaped resource/material/coverage errors",
          "line": 61,
          "path": "qa/solver-choice.test.mjs",
          "scope": "检查器拒绝资源、物料与覆盖错误。",
          "sha256": "2acf7fe29d78c403b1930084105bcc31fe71bda7593ef27ab1764d7feb30871c",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/solver-choice.test.mjs#L61",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "solver-status": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有五类状态解释的注入考题，但注入状态不等于真实引擎全路径已经验证。",
      "scenarios": [
        {
          "title": "SOL14-17/21 five raw statuses remain distinct; injected status tests are contract evidence only",
          "line": 32,
          "path": "qa/solver-choice.test.mjs",
          "scope": "区分最优、可行、未知、不可行与模型无效，仅证明状态约定。",
          "sha256": "2acf7fe29d78c403b1930084105bcc31fe71bda7593ef27ab1764d7feb30871c",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/solver-choice.test.mjs#L32",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "independent-check": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有故意制造错误结果让独立检查器拒绝的反例，但缺少与本条完整范围绑定的逐次自动回归交付证明。",
      "scenarios": [
        {
          "title": "SOL19 independent checker vetoes solver-shaped resource/material/coverage errors",
          "line": 61,
          "path": "qa/solver-choice.test.mjs",
          "scope": "检查器拒绝求解器形状正确但资源、物料或覆盖错误的候选。",
          "sha256": "2acf7fe29d78c403b1930084105bcc31fe71bda7593ef27ab1764d7feb30871c",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/solver-choice.test.mjs#L61",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "exact-quantity": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有精度缺失、截断、溢出和单位不明的拒绝考题，精确数量语义有可定位的算例。",
      "scenarios": [
        {
          "title": "missing/invalid precision, units, counts and cycles are located refusals",
          "line": 71,
          "path": "qa/solver-choice-exact.test.mjs",
          "scope": "精度、单位、数量或循环不合法时给出明确拒绝。",
          "sha256": "d76c6b2553988e34b7007d747fc50af78da4dce3da6c985298b6b35b1a84f013",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/solver-choice-exact.test.mjs#L71",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "SOL10 exact scaling preserves approved precision and rejects truncation/overflow",
          "line": 21,
          "path": "qa/solver-choice.test.mjs",
          "scope": "整数换算保留批准精度，拒绝截断与溢出。",
          "sha256": "2acf7fe29d78c403b1930084105bcc31fe71bda7593ef27ab1764d7feb30871c",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/solver-choice.test.mjs#L21",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "assistant-dialogue": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有数据引用、跨工作区附件和开放分析到确认试排的工程场景；未据此宣称真实远端对话已验收。",
      "scenarios": [
        {
          "title": "199 unmet demands and document/history data are read by reference, with constant-size forwarding for larger plans",
          "line": 22,
          "path": "qa/workbook-assistant-context.test.mjs",
          "scope": "199条未排通过引用传递，正文不随明细线性增长。",
          "sha256": "838769f044e5521ed453eb34cac28e97312b0d7313d4103dcaac39dba87c2619",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-assistant-context.test.mjs#L22",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "assistant isolates users, returns consultation evidence, and saves a verified replan only after confirmation",
          "line": 86,
          "path": "qa/workbook-assistant.test.mjs",
          "scope": "分析隔离用户，确认后才保存经过核对的重排。",
          "sha256": "0c5e00faa5cb1ea7e0618e81c67e10f9487b3dc8df656820546378798d7f614c",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-assistant.test.mjs#L86",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "assistant-protection": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有确认后试排与保存的综合场景，但各保护条件和过期版本的细分确认仍需关联到本条。",
      "scenarios": [
        {
          "title": "assistant isolates users, returns consultation evidence, and saves a verified replan only after confirmation",
          "line": 86,
          "path": "qa/workbook-assistant.test.mjs",
          "scope": "按用户隔离提问与候选，确认后才保存。",
          "sha256": "0c5e00faa5cb1ea7e0618e81c67e10f9487b3dc8df656820546378798d7f614c",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-assistant.test.mjs#L86",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "a saved legacy proposal carries its stated priority and delivery protection into confirmation",
          "line": 30,
          "path": "qa/workbook-assistant.test.mjs",
          "scope": "旧提案保留其明确优先级和交付保护。",
          "sha256": "0c5e00faa5cb1ea7e0618e81c67e10f9487b3dc8df656820546378798d7f614c",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-assistant.test.mjs#L30",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    },
    "assistant-version": {
      "level": "L2",
      "label": "L2 候选 · 有考题",
      "provisional": true,
      "summary": "已有确认后试排与保存的综合场景，但各保护条件和过期版本的细分确认仍需关联到本条。",
      "scenarios": [
        {
          "title": "assistant isolates users, returns consultation evidence, and saves a verified replan only after confirmation",
          "line": 86,
          "path": "qa/workbook-assistant.test.mjs",
          "scope": "按用户隔离提问与候选，确认后才保存。",
          "sha256": "0c5e00faa5cb1ea7e0618e81c67e10f9487b3dc8df656820546378798d7f614c",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-assistant.test.mjs#L86",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        },
        {
          "title": "a saved legacy proposal carries its stated priority and delivery protection into confirmation",
          "line": 30,
          "path": "qa/workbook-assistant.test.mjs",
          "scope": "旧提案保留其明确优先级和交付保护。",
          "sha256": "0c5e00faa5cb1ea7e0618e81c67e10f9487b3dc8df656820546378798d7f614c",
          "url": "https://github.com/huiliangtao666/APS/blob/50b64ce7a2ee84b1cdc09b95957bd0d426fd38df/qa/workbook-assistant.test.mjs#L30",
          "evidenceType": "scenario-definition",
          "executionStatus": "NOT_EXECUTED_THIS_REVIEW"
        }
      ],
      "gaps": [
        "本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。",
        "还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。"
      ],
      "nextStep": "确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。",
      "confirmation": "待业务确认",
      "businessStatus": "本次标记不改变原有业务生效状态。",
      "latestVerification": "所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。"
    }
  }
};
