(module
  (import "device" "read" (func $read (param i32) (result i32)))
  (import "device" "ram" (memory 1 4))
  (import "device" "jumps" (table 3 funcref))
  (import "device" "clock" (global (mut i64)))
  (export "sample" (func $read))
  (func (export "square") (param i32) (result i32)
    local.get 0
    local.get 0
    i32.mul))
