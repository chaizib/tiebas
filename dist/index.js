"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
// 百度贴吧自动签到 GitHub Action 脚本
const apiService_1 = require("./apiService");
const dataProcessor_1 = require("./dataProcessor");
const utils_1 = require("./utils");
const notify_1 = require("./notify");
const fs = __importStar(require("fs"));
// 标记「本轮已推送失败通知」，供 workflow 的 failure 兜底步骤去重
function markNotified(accountLabel, reason) {
    const outFile = process.env.GITHUB_OUTPUT;
    if (outFile) {
        try {
            fs.appendFileSync(outFile, `notify_sent=true\nnotify_reason=${reason.replace(/[\r\n]/g, ' ').slice(0, 200)}\n`);
        }
        catch (e) {
            console.error(`⚠️ 写入通知标记失败: ${e.message}`);
        }
    }
    console.log(`${accountLabel}📮 已触发失败通知: ${reason}`);
}
// 解析 BDUSS 列表：支持换行、逗号、分号、空格分隔，自动去重去空
function parseBdussList(raw) {
    if (!raw)
        return [];
    const list = raw
        .split(/[\n\r,，;；\s]+/)
        .map(item => item.trim())
        .filter(Boolean);
    return list.filter((item, index) => list.indexOf(item) === index);
}
// 执行单个账号的签到流程（逻辑与原版完全一致）
function runForAccount(bduss, accountIndex, totalAccounts) {
    return __awaiter(this, void 0, void 0, function* () {
        const startTime = Date.now();
        const accountLabel = totalAccounts > 1 ? `[账号 ${accountIndex}/${totalAccounts}] ` : '';
        try {
            console.log('==========================================');
            console.log('🏆 开始执行 百度贴吧自动签到 脚本...');
            console.log('==========================================');
            // 获取当前时间
            const now = new Date();
            // 标准时间和北京时间
            console.log(`📅 标准时间: ${(0, utils_1.formatDate)(now, 'UTC', '+0')}`);
            console.log(`📅 北京时间: ${(0, utils_1.formatDate)(now, 'Asia/Shanghai', '+8')}`);
            // 1. 验证登录凭证
            console.log('▶️ 步骤1: 验证登录凭证...');
            const userInfo = yield (0, apiService_1.login)(bduss);
            console.log(`🔑 登录凭证验证结果: ${JSON.stringify({
                status: userInfo.status,
                userId: userInfo.userId ? String(userInfo.userId).substring(0, 3) + '***' : undefined,
                isValid: userInfo.isValid
            })}`);
            if (userInfo.status === 200) {
                console.log('✅ 验证BDUSS成功');
            }
            else {
                throw new Error('验证BDUSS失败，请检查BDUSS是否有效');
            }
            // 2. 获取贴吧列表和TBS
            console.log('▶️ 步骤2: 获取贴吧列表和TBS...');
            const tiebaList = yield (0, apiService_1.getTiebaList)(bduss);
            if (tiebaList.length === 0) {
                // BDUSS 失效可能表现为返回空列表，必须视为失败以触发通知
                throw new Error('未找到关注的贴吧，可能是 BDUSS 已失效（或账号确实没有关注任何贴吧）');
            }
            else {
                console.log(`📋 共找到 ${tiebaList.length} 个关注的贴吧`);
            }
            // 3. 执行签到过程
            console.log('▶️ 步骤3: 开始签到过程...');
            // 获取TBS
            const tbs = yield (0, apiService_1.getTbs)(bduss);
            // 配置批量签到的大小和间隔
            const batchSize = parseInt(process.env.BATCH_SIZE || '5', 10);
            const batchInterval = parseInt(process.env.BATCH_INTERVAL || '1000', 10);
            // 配置重试相关参数
            const maxRetries = parseInt(process.env.MAX_RETRIES || '3', 10); // 最大重试次数，默认3次
            const retryInterval = parseInt(process.env.RETRY_INTERVAL || '5000', 10); // 重试间隔，默认5秒
            // 按批次处理签到
            const signResults = [];
            let alreadySignedCount = 0;
            let successCount = 0;
            let failedCount = 0;
            // 开始批量处理
            console.log(`📊 开始批量处理签到，每批 ${batchSize} 个，间隔 ${batchInterval}ms`);
            for (let i = 0; i < tiebaList.length; i += batchSize) {
                const batchTiebas = tiebaList.slice(i, i + batchSize);
                const batchPromises = [];
                const currentBatch = Math.floor(i / batchSize) + 1;
                const totalBatches = Math.ceil(tiebaList.length / batchSize);
                console.log(`📌 批次 ${currentBatch}/${totalBatches}: 处理 ${batchTiebas.length} 个贴吧`);
                // 记录本批次中需要签到的贴吧
                const needSignTiebas = [];
                for (let j = 0; j < batchTiebas.length; j++) {
                    const tieba = batchTiebas[j];
                    const tiebaName = tieba.forum_name;
                    const tiebaIndex = i + j + 1; // 全局索引，仅用于结果存储
                    // 已签到的贴吧跳过
                    if (tieba.is_sign === 1) {
                        alreadySignedCount++;
                        signResults.push({
                            success: true,
                            message: '已经签到过了',
                            name: tiebaName,
                            index: tiebaIndex,
                            info: {}
                        });
                        continue;
                    }
                    // 需要签到的贴吧
                    needSignTiebas.push({
                        tieba,
                        tiebaName,
                        tiebaIndex
                    });
                    // 添加签到任务
                    const signPromise = (() => __awaiter(this, void 0, void 0, function* () {
                        try {
                            const result = yield (0, apiService_1.signTieba)(bduss, tiebaName, tbs, tiebaIndex);
                            const processedResult = (0, dataProcessor_1.processSignResult)(result);
                            // 更新计数
                            if (processedResult.success) {
                                if (processedResult.message === '已经签到过了') {
                                    alreadySignedCount++;
                                }
                                else {
                                    successCount++;
                                }
                            }
                            else {
                                failedCount++;
                            }
                            return Object.assign(Object.assign({}, processedResult), { name: tiebaName, index: tiebaIndex });
                        }
                        catch (error) {
                            failedCount++;
                            return {
                                success: false,
                                message: error.message,
                                name: tiebaName,
                                index: tiebaIndex,
                                info: {}
                            };
                        }
                    }))();
                    batchPromises.push(signPromise);
                }
                // 等待当前批次的签到任务完成
                const batchResults = yield Promise.all(batchPromises);
                // 收集签到失败的贴吧
                const failedTiebas = [];
                batchResults.forEach(result => {
                    if (!result.success) {
                        // 找到该贴吧的原始信息
                        const failedTieba = needSignTiebas.find(t => t.tiebaName === result.name);
                        if (failedTieba) {
                            failedTiebas.push(failedTieba);
                        }
                    }
                });
                // 将当前批次结果添加到总结果中
                signResults.push(...batchResults);
                // 每批次后输出简洁的进度统计
                console.log(`✅ 批次${currentBatch}完成: ${i + batchTiebas.length}/${tiebaList.length} | ` +
                    `成功: ${successCount} | 已签: ${alreadySignedCount} | 失败: ${failedCount}`);
                // 如果有失败的贴吧，进行重试
                if (failedTiebas.length > 0) {
                    // 进行多次重试
                    for (let retryCount = 1; retryCount <= maxRetries; retryCount++) {
                        if (failedTiebas.length === 0)
                            break; // 如果没有失败的贴吧了，就退出重试循环
                        console.log(`🔄 第${retryCount}/${maxRetries}次重试: 检测到 ${failedTiebas.length} 个贴吧签到失败，等待 ${retryInterval / 1000} 秒后重试...`);
                        yield new Promise(resolve => setTimeout(resolve, retryInterval));
                        console.log(`🔄 开始第${retryCount}次重试签到失败的贴吧...`);
                        const retryPromises = [];
                        const stillFailedTiebas = []; // 保存本次重试后仍然失败的贴吧
                        // 对失败的贴吧重新签到
                        for (const failedTieba of failedTiebas) {
                            const { tieba, tiebaName, tiebaIndex } = failedTieba;
                            const retryPromise = (() => __awaiter(this, void 0, void 0, function* () {
                                try {
                                    console.log(`🔄 第${retryCount}次重试签到: ${(0, utils_1.maskTiebaName)(tiebaName)}`);
                                    const result = yield (0, apiService_1.signTieba)(bduss, tiebaName, tbs, tiebaIndex);
                                    const processedResult = (0, dataProcessor_1.processSignResult)(result);
                                    // 更新计数和结果
                                    if (processedResult.success) {
                                        // 找到之前失败的结果并移除
                                        const failedResultIndex = signResults.findIndex(r => r.name === tiebaName && !r.success);
                                        if (failedResultIndex !== -1) {
                                            signResults.splice(failedResultIndex, 1);
                                        }
                                        // 添加成功的结果
                                        signResults.push(Object.assign(Object.assign({}, processedResult), { name: tiebaName, index: tiebaIndex, retried: true, retryCount: retryCount }));
                                        // 更新计数
                                        failedCount--;
                                        if (processedResult.message === '已经签到过了') {
                                            alreadySignedCount++;
                                        }
                                        else {
                                            successCount++;
                                        }
                                        console.log(`✅ ${(0, utils_1.maskTiebaName)(tiebaName)} 第${retryCount}次重试签到成功`);
                                        return { success: true, tiebaName };
                                    }
                                    else {
                                        console.log(`❌ ${(0, utils_1.maskTiebaName)(tiebaName)} 第${retryCount}次重试签到仍然失败: ${processedResult.message}`);
                                        // 将此贴吧保存到仍然失败的列表中，准备下一次重试
                                        stillFailedTiebas.push(failedTieba);
                                        return { success: false, tiebaName };
                                    }
                                }
                                catch (error) {
                                    console.log(`❌ ${(0, utils_1.maskTiebaName)(tiebaName)} 第${retryCount}次重试签到出错: ${error.message}`);
                                    // 将此贴吧保存到仍然失败的列表中，准备下一次重试
                                    stillFailedTiebas.push(failedTieba);
                                    return { success: false, tiebaName };
                                }
                            }))();
                            retryPromises.push(retryPromise);
                        }
                        // 等待所有重试完成
                        yield Promise.all(retryPromises);
                        // 更新失败的贴吧列表，用于下一次重试
                        failedTiebas.length = 0;
                        failedTiebas.push(...stillFailedTiebas);
                        // 重试后统计
                        console.log(`🔄 第${retryCount}次重试完成，当前统计: 成功: ${successCount} | 已签: ${alreadySignedCount} | 失败: ${failedCount}`);
                        // 如果所有贴吧都已成功签到，提前结束重试
                        if (failedTiebas.length === 0) {
                            console.log(`🎉 所有贴吧签到成功，不需要继续重试`);
                            break;
                        }
                        // 如果不是最后一次重试，并且还有失败的贴吧，则短暂暂停
                        if (retryCount < maxRetries && failedTiebas.length > 0) {
                            console.log(`⏳ 准备第${retryCount + 1}次重试...`);
                            yield new Promise(resolve => setTimeout(resolve, 1000)); // 短暂暂停以便于查看日志
                        }
                    }
                    // 最终重试结果
                    if (failedTiebas.length > 0) {
                        console.log(`⚠️ 经过 ${maxRetries} 次重试后，仍有 ${failedTiebas.length} 个贴吧签到失败`);
                    }
                    else {
                        console.log(`🎉 重试成功！所有贴吧都已成功签到`);
                    }
                }
                // 在批次之间添加延迟，除非是最后一批
                if (i + batchSize < tiebaList.length) {
                    console.log(`⏳ 等待 ${batchInterval / 1000} 秒后处理下一批...`);
                    yield new Promise(resolve => setTimeout(resolve, batchInterval));
                }
            }
            // 4. 汇总结果
            console.log('▶️ 步骤4: 汇总签到结果');
            const summary = (0, dataProcessor_1.summarizeResults)(signResults);
            const summaryText = (0, dataProcessor_1.formatSummary)(summary);
            // 完成
            console.log('==========================================');
            console.log(summaryText);
            console.log('==========================================');
            // 5. 发送通知 - 失败必推送，不再依赖 ENABLE_NOTIFY 开关
            if (failedCount > 0) {
                console.log('▶️ 步骤5: 发送通知 (由于签到失败而触发，失败必推送)');
                yield (0, notify_1.sendNotification)(`${accountLabel}❌ 贴吧签到存在失败\n\n${summaryText}`);
                markNotified(accountLabel, `签到失败 ${failedCount} 个`);
            }
            else {
                console.log('ℹ️ 签到全部成功，跳过通知发送');
            }
            return true;
        }
        catch (error) {
            console.error('==========================================');
            console.error(`❌ 错误: ${error.message}`);
            if (error.response) {
                console.error('📡 服务器响应:');
                console.error(`状态码: ${error.response.status}`);
                console.error(`数据: ${JSON.stringify(error.response.data)}`);
            }
            console.error('==========================================');
            // 发送错误通知 - 任何异常（代码错误 / 网络错误 / BDUSS 过期）都必推送
            try {
                console.log('▶️ 步骤5: 发送通知 (脚本执行出错，失败必推送)');
                yield (0, notify_1.sendNotification)(`${accountLabel}❌ 签到脚本执行失败!\n\n错误信息: ${error.message}`);
                markNotified(accountLabel, `脚本异常: ${error.message}`);
            }
            catch (e) {
                console.error(`❌ 发送错误通知失败: ${e.message}`);
            }
            return false; // 单个账号失败不中断其它账号
        }
        finally {
            // 无论成功还是失败都会执行的代码
            const endTime = Date.now();
            const executionTime = (endTime - startTime) / 1000;
            console.log(`⏱️ 总执行时间: ${executionTime.toFixed(2)}秒`);
            console.log('==========================================');
        }
    });
}
// 入口：解析全部 BDUSS，为每个账号依次执行完整签到流程
(() => __awaiter(void 0, void 0, void 0, function* () {
    const accounts = parseBdussList(process.env.BDUSS);
    if (accounts.length === 0) {
        console.error('❌ 缺少必要的环境变量: BDUSS（支持多个 BDUSS 用换行或逗号分隔）');
        try {
            yield (0, notify_1.sendNotification)('❌ 签到脚本执行失败!\n\n错误信息: 缺少必要的环境变量 BDUSS（Action 层配置缺失）');
            markNotified('', '缺少 BDUSS 环境变量');
        }
        catch (e) {
            console.error(`❌ 发送错误通知失败: ${e.message}`);
        }
        process.exit(1);
    }
    console.log('==========================================');
    console.log(`🏆 检测到 ${accounts.length} 个 BDUSS，将依次为每个账号执行签到`);
    console.log('==========================================');
    let failedAccounts = 0;
    for (let i = 0; i < accounts.length; i++) {
        const ok = yield runForAccount(accounts[i], i + 1, accounts.length);
        if (!ok)
            failedAccounts++;
        if (i < accounts.length - 1) {
            console.log('⏳ 等待 3 秒后处理下一个账号...');
            yield new Promise(resolve => setTimeout(resolve, 3000));
        }
    }
    console.log('==========================================');
    console.log(`📊 多账号签到完成: 共 ${accounts.length} 个账号 | 成功 ${accounts.length - failedAccounts} | 失败 ${failedAccounts}`);
    console.log('==========================================');
    if (failedAccounts > 0) {
        // 多账号时再补一条汇总，明确哪几个账号失败（单账号已由上面的通知覆盖）
        if (accounts.length > 1) {
            try {
                yield (0, notify_1.sendNotification)(`❌ 多账号签到汇总: ${failedAccounts}/${accounts.length} 个账号执行失败，请检查各账号的失败通知`);
                markNotified('', `多账号汇总 ${failedAccounts}/${accounts.length} 失败`);
            }
            catch (e) {
                console.error(`❌ 发送汇总通知失败: ${e.message}`);
            }
        }
        process.exit(1);
    }
}))();
