#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把 runtime.yaml 里的 US 节点同步到 mihomo 的 config.yaml。

做什么：
  1. 从 SOURCE(runtime.yaml) 中筛出所有 US 节点（名字带 🇺🇸 或独立 "US" 词）。
  2. 用筛出的节点整体替换 TARGET(config.yaml) 里的 `proxies:` 段。
  3. 同步刷新 `proxy-groups:` 里各分组引用的 US 节点名（订阅新增/删除节点时分组不会失效）。
  4. 其余部分（端口、DNS、rule-providers、rules 等）原样保留，只动 proxies / proxy-groups 两个段。
  5. 写盘前自动备份，写盘后用 YAML 重新解析校验。

用法：
  python3 update_mihomo_us.py                # 真正写入（先备份）
  python3 update_mihomo_us.py --dry-run      # 只打印将要写入的内容，不落盘
  python3 update_mihomo_us.py --list         # 只列出 SOURCE 中识别到的 US 节点
"""

import argparse
import re
import shutil
import sys
import time
from pathlib import Path

import yaml

DEFAULT_SOURCE = "/Users/senti/Library/Application Support/proxy-launcher/mihomo/runtime.yaml"
DEFAULT_TARGET = "/opt/homebrew/etc/mihomo/config.yaml"

US_FLAG = "\U0001F1FA\U0001F1F8"          # 🇺🇸
US_WORD = re.compile(r"(?<![A-Za-z])US(?![A-Za-z])")


def is_us(name: str) -> bool:
    """名字带 🇺🇸 旗标，或含独立的 US 词（例如 'US高倍' / '[Hy2]US 01'）。"""
    if not isinstance(name, str):
        return False
    return US_FLAG in name or bool(US_WORD.search(name))


def flow_line(obj) -> str:
    """把一个 dict/list 序列化成单行 flow 风格 YAML（保持 mihomo 现有写法）。"""
    s = yaml.safe_dump(
        obj, default_flow_style=True, allow_unicode=True,
        sort_keys=False, width=1 << 30,
    )
    return s.strip()


def load_yaml(path: Path):
    with path.open("r", encoding="utf-8") as f:
        return yaml.safe_load(f)


def find_block_bounds(lines, key):
    """返回顶层 key（无缩进）所在行号，找不到返回 -1。"""
    pat = re.compile(r"^" + re.escape(key) + r"\s*:\s*(#.*)?$")
    for i, ln in enumerate(lines):
        if pat.match(ln.rstrip("\n")):
            return i
    return -1


def main():
    ap = argparse.ArgumentParser(description="同步 runtime.yaml 的 US 节点到 mihomo config.yaml")
    ap.add_argument("--source", default=DEFAULT_SOURCE, help="源 runtime.yaml 路径")
    ap.add_argument("--target", default=DEFAULT_TARGET, help="目标 config.yaml 路径")
    ap.add_argument("--dry-run", action="store_true", help="只打印，不写盘")
    ap.add_argument("--list", action="store_true", help="仅列出源文件中的 US 节点")
    args = ap.parse_args()

    src, tgt = Path(args.source), Path(args.target)
    for p in (src, tgt):
        if not p.is_file():
            sys.exit(f"[错误] 文件不存在: {p}")

    # ---- 1. 从源文件筛 US 节点（保留原始顺序与完整字段） ----
    src_data = load_yaml(src) or {}
    src_proxies = src_data.get("proxies") or []
    us_nodes = [p for p in src_proxies if is_us(p.get("name", ""))]

    if not us_nodes:
        sys.exit("[错误] 源文件中没有识别到任何 US 节点，未做修改。")

    us_names = [p["name"] for p in us_nodes]

    if args.list:
        print(f"在 {src} 中识别到 {len(us_nodes)} 个 US 节点：")
        for i, n in enumerate(us_nodes, 1):
            print(f"  {i:2d}. {n['name']:30s} {n.get('type',''):10s} {n.get('server','')}:{p_port(n)}")
        return

    # ---- 2. 读取目标文件并定位要替换的段 ----
    tgt_text = tgt.read_text(encoding="utf-8")
    lines = tgt_text.splitlines(keepends=True)
    idx_proxies = find_block_bounds(lines, "proxies")
    idx_groups = find_block_bounds(lines, "proxy-groups")
    idx_anchor = find_block_bounds(lines, "rule-anchor")
    if min(idx_proxies, idx_groups, idx_anchor) < 0:
        sys.exit("[错误] 目标文件缺少 proxies / proxy-groups / rule-anchor 顶层段，无法安全定位。")

    tgt_data = load_yaml(tgt) or {}
    tgt_proxies = tgt_data.get("proxies") or []
    tgt_groups = tgt_data.get("proxy-groups") or []
    old_us_names = {p.get("name") for p in tgt_proxies if is_us(p.get("name", ""))}

    # ---- 3. 重建 proxies 段 ----
    new_proxies_lines = ["    - " + flow_line(node) + "\n" for node in us_nodes]

    # ---- 4. 重建 proxy-groups 段：把旧的 US 节点名替换成新的 US 节点名 ----
    new_groups_lines = []
    for grp in tgt_groups:
        members = grp.get("proxies") or []
        rebuilt, inserted = [], False
        for m in members:
            if m in old_us_names:
                if not inserted:
                    rebuilt.extend(us_names)
                    inserted = True
                # 旧的 US 节点名丢弃（已被新集合替代）
            else:
                rebuilt.append(m)
        # 该组原本不引用任何 US 节点（如 🎯Direct），保持不动
        grp2 = dict(grp)
        grp2["proxies"] = rebuilt if inserted else members
        new_groups_lines.append("    - " + flow_line(grp2) + "\n")

    # ---- 5. 拼装新文件：只换两个段，其余原样保留 ----
    out = []
    out.extend(lines[:idx_proxies])            # proxies: 之前
    out.append("proxies:\n")
    out.extend(new_proxies_lines)
    out.append(lines[idx_groups])              # proxy-groups: 这一行
    out.extend(new_groups_lines)
    out.extend(lines[idx_anchor:])             # rule-anchor: 及之后全部原样
    new_text = "".join(out)

    # ---- 6. 校验 ----
    try:
        parsed = yaml.safe_load(new_text)
    except Exception as e:
        sys.exit(f"[错误] 生成的新内容 YAML 解析失败，未写盘：{e}")
    got_names = [p["name"] for p in (parsed.get("proxies") or [])]
    if got_names != us_names:
        sys.exit("[错误] 生成结果校验不一致，未写盘。")

    # ---- 7. 差异摘要 ----
    old_by_name = {p.get("name"): p for p in tgt_proxies}
    print(f"源文件 US 节点 {len(us_nodes)} 个 -> 目标文件")
    for n in us_nodes:
        old = old_by_name.get(n["name"])
        if old is None:
            print(f"  + 新增  {n['name']}")
        else:
            changes = [k for k in n if old.get(k) != n[k]]
            if changes:
                detail = ", ".join(f"{k}: {old.get(k)!r}->{n[k]!r}" for k in changes)
                print(f"  ~ 更新  {n['name']}  [{detail}]")
            else:
                print(f"  = 不变  {n['name']}")
    for name in old_us_names - set(us_names):
        print(f"  - 移除  {name}")
    for grp in tgt_groups:
        old_m = grp.get("proxies") or []
        if any(m in old_us_names for m in old_m):
            print(f"  分组 {grp.get('name')}: {len(old_m)} -> "
                  f"{len([m for m in old_m if m not in old_us_names]) + len(us_names)} 项")

    if args.dry_run:
        print("\n[dry-run] 未写盘。生成内容如下：\n" + "-" * 60)
        print(new_text)
        print("-" * 60)
        return

    # ---- 8. 备份 + 写入 ----
    backup = tgt.with_name(tgt.name + time.strftime(".bak.%Y%m%d-%H%M%S"))
    shutil.copy2(tgt, backup)
    tgt.write_text(new_text, encoding="utf-8")
    print(f"\n[完成] 已写入 {tgt}")
    print(f"[备份] {backup}")
    print("提示：若 mihomo 正在使用该文件，需重载配置后生效（可调用其 external-controller 的 /configs 接口或重启服务）。")


def p_port(node):
    return node.get("port", "")


if __name__ == "__main__":
    main()
