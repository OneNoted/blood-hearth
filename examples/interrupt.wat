(module
  (type $read (func (param i32) (result i64 i32)))
  (import "probe" "power_on" (func $boot))
  (import "probe" "latch" (func $sample (type $read)))
  (import "probe" "clear" (func $clear (param i64)))
  (table 1 funcref)
  (elem (i32.const 0) $sample)
  (start $boot)
  (export "read" (func $sample))
  (func (export "interrupt") (param $line i32) (result i64 i32)
    (local $time i64) (local $code i32)
    local.get $line
    i32.const 0
    call_indirect (type $read)
    local.set $code
    local.tee $time
    call $clear
    local.get $time
    local.get $code
    i32.const 255
    i32.and))
