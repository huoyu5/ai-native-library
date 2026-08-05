# AI 原生图书管理

本领域描述面向中小学图书馆的馆藏与流通管理。公共图书馆和高校图书馆不属于首个可交付版本的范围。

## Language

**School Library（学校图书馆）**:
由小学或中学运营、为其在校群体提供馆藏和借阅服务的图书馆；这是产品首个版本服务的机构类型。
_Avoid_: 公共图书馆、高校图书馆

**Patron（借阅读者）**:
有资格使用图书馆馆藏与流通服务的人，不以是否拥有登录账号为前提。
_Avoid_: Reader、User、Account

**User Account（登录账号）**:
用于登录系统的身份；可以关联 Patron，但 Patron 不一定拥有 User Account。
_Avoid_: Patron、读者档案

**Role（角色）**:
分配给 User Account 的一组职责与权限；一个 User Account 可以同时拥有多个 Role。
_Avoid_: 用户类型、互斥身份

**Librarian（馆员）**:
负责馆藏、流通、Patron 档案、借阅政策与业务报表的 Role。
_Avoid_: System Administrator、普通工作人员

**System Administrator（系统管理员）**:
负责登录账号、角色授权、学校系统集成、安全设置与审计的 Role，不负责日常图书馆业务。
_Avoid_: Librarian、超级馆员

**Catalog Record（书目记录）**:
描述馆藏中一个具体版本与载体的书目信息；不同版次或载体使用不同的 Catalog Record。
_Avoid_: Copy、抽象作品

**Copy（馆藏册）**:
某个 Catalog Record 下可独立盘点和流通的实体单册，拥有自身的馆藏身份与当前状态。
_Avoid_: Catalog Record、书名

**Patron Category（读者类别）**:
用于匹配借阅政策的 Patron 分类，例如学生或教师；它不表示系统权限。
_Avoid_: Role、用户类型

**Material Category（资料类别）**:
用于表达馆藏流通限制并匹配借阅政策的分类，例如普通外借或仅馆内阅览。
_Avoid_: Catalog Record、Copy 状态

**Borrowing Policy（借阅政策）**:
按 Patron Category 与 Material Category 的组合确定借阅数量、期限和续借次数的规则集合；政策变更不追溯改变已有 Loan。
_Avoid_: Role、临时特批

**Loan（借阅）**:
记录一册 Copy 在一段时间内借给某位 Patron 的业务事实，并保留借出时适用的关键借阅条款。
_Avoid_: 预约、Copy 状态

**Overdue Loan（逾期借阅）**:
到期日已过且 Copy 尚未归还的 Loan；在首个版本中，它不构成罚金或其他金钱债务。
_Avoid_: Fine、应收款

**School Roster（学校名册）**:
由学校维护的学生与教职工身份、班级及在校状态来源，可批量导入以建立或更新 Patron；它不是图书馆业务档案。
_Avoid_: Patron 档案、User Account 列表

**Inactive Patron（停用读者）**:
已失去新增借阅与预约资格的 Patron；其历史 Loan 与尚未解决的流通事项仍然保留。
_Avoid_: 已删除读者、已结清读者

**Hold（预约）**:
Patron 对某个 Catalog Record 下未来可用 Copy 的借阅请求；它不指定某一册 Copy，也不是 Loan。
_Avoid_: Loan、Copy 预留

**Hold Queue（预约队列）**:
同一 Catalog Record 下按创建时间排列的有效 Hold；下一册可用 Copy 总是先提供给队首 Patron。
_Avoid_: 优先级名单、人工排序

**Pickup Window（取书期限）**:
队首 Patron 获得可用 Copy 后可以取书的有限时间；到期未取时，机会转给 Hold Queue 的下一位。
_Avoid_: Loan 期限、借阅期限

**Reading History（阅读历史）**:
Patron 过去的 Loan 记录集合；它是敏感的图书馆记录，不等同于可供工作人员任意分析的兴趣画像。
_Avoid_: 兴趣画像、推荐标签

**AI Context（AI 上下文）**:
为一次 AI 请求提供的最小必要信息集合；默认只包含公开书目、当前问题与必要的匿名业务信息。
_Avoid_: 数据库快照、完整读者档案

**Cataloging Proposal（编目建议）**:
AI 为新建或修改 Catalog Record 提出的、带来源信息的候选书目内容；在 Librarian 批准前，它不是正式馆藏数据。
_Avoid_: Catalog Record、自动编目结果

**Field Provenance（字段来源）**:
Catalog Record 关键字段的来源与确认状态，用于区分馆员确认值、可验证的外部书目值和 AI 建议值。
_Avoid_: 修改时间、整条记录来源

**Duplicate Candidate（重复候选）**:
基于 ISBN 或其他书目信号被认为可能代表同一版本的多个 Catalog Record；只有 Librarian 裁决后才能合并。
_Avoid_: 已确认重复、自动合并结果

**Accession Barcode（馆藏条码）**:
由图书馆分配给单册 Copy 的永久唯一身份；Copy 退出馆藏后，该条码也不再复用。
_Avoid_: ISBN、Catalog Record 标识

**Copy Availability（馆藏可用性）**:
Copy 当前能否满足新 Loan 的业务判断，由有效 Loan、Hold 分配和 Copy Disposition 共同决定。
_Avoid_: Copy 实体状态、Loan 状态

**Copy Disposition（馆藏处置状态）**:
Copy 在馆藏中的实体处置情况，例如正常在馆、损坏、遗失或退出馆藏；它独立于 Loan 和 Hold。
_Avoid_: 借出状态、逾期状态

**Unresolved Loan（未解决借阅）**:
因 Copy 遗失或其他异常而尚未完成结案的 Loan；在 Copy 归还或 Librarian 作出最终处置前仍然有效。
_Avoid_: 已关闭借阅、已结清责任

**Withdrawal（退出馆藏）**:
Librarian 确认某册 Copy 不再属于有效馆藏的永久处置；其 Accession Barcode 和历史记录仍然保留。
_Avoid_: 删除 Copy、暂时不可借

**Audit Event（审计事件）**:
一次业务变更的不可篡改记录，标明实际 User Account、当时的 Role、时间、来源、变更内容及必要理由；AI 是操作来源而不是责任主体。
_Avoid_: 应用日志、AI 账号

**Policy Override（政策特批）**:
Librarian 对单次 Loan 的借阅期限、续借次数或数量限制作出的有理由例外；它必须产生 Audit Event，且不改变 Borrowing Policy 本身。
_Avoid_: 修改政策、绕过权限、无痕例外
