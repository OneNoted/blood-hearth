(module
  (memory 1 2)
  (global $used (mut i32) (i32.const 0))
  (data $signature "LOG1")
  (func $clear (export "clear")
    i32.const 4 i32.const 0 i32.const 8 memory.fill
    i32.const 0 global.set $used)
  (func $stamp (export "stamp")
    i32.const 0 i32.const 0 i32.const 4 memory.init $signature)
  (func $boot
    call $stamp
    data.drop $signature
    call $clear)
  (start $boot)
  (func (export "header") (result i32)
    i32.const 0 i32.load)
  (func (export "count") (result i32) global.get $used)
  (func $push (export "push") (param $v i32)
    i32.const 6 i32.const 4 i32.const 6 memory.copy
    i32.const 4 local.get $v i32.store16
    global.get $used i32.const 4 i32.lt_u
    if
      global.get $used i32.const 1 i32.add global.set $used
    end)
  (func (export "interrupt") (param $v i32)
    local.get $v call $push
    unreachable)
  (func $at (export "at") (param $i i32) (result i32)
    local.get $i global.get $used i32.ge_u
    if unreachable end
    local.get $i i32.const 2 i32.mul
    i32.load16_s offset=4)
  (func (export "mean") (result i32)
    (local $i i32) (local $sum i32)
    block $end
      loop $next
        local.get $i global.get $used i32.ge_u br_if $end
        local.get $sum local.get $i call $at i32.add local.set $sum
        local.get $i i32.const 1 i32.add local.set $i
        br $next
      end
    end
    local.get $sum global.get $used i32.div_s)
  (func (export "reserve") (param $pages i32) (result i32)
    local.get $pages memory.grow)
  (func (export "pages") (result i32) memory.size)
)
