(module
  (type $pair (func (param i32 i32) (result i32 i32)))
  (func $gcd (param $a i32) (param $b i32) (result i32)
    local.get $b
    i32.eqz
    if (result i32)
      local.get $a
    else
      local.get $b
      local.get $a
      local.get $b
      i32.rem_u
      call $gcd
    end)
  (func $cycle (export "cycle") (param $a i32) (param $b i32) (result i32)
    local.get $a i32.const 1 i32.sub i32.const 1439 i32.gt_u
    local.get $b i32.const 1 i32.sub i32.const 1439 i32.gt_u
    i32.or
    if unreachable end
    local.get $a
    local.get $a local.get $b call $gcd
    i32.div_u
    local.get $b
    i32.mul)
  (func $routes (export "routes") (param $a i32) (param $b i32) (param $minute i32) (result i32)
    local.get $minute local.get $a i32.rem_u i32.eqz
    local.get $minute local.get $b i32.rem_u i32.eqz
    i32.const 1 i32.shl i32.or)
  (func $load (export "load") (param $routes i32) (result i32)
    block $none
      block $both
        block $second
          block $first
            local.get $routes
            br_table $none $first $second $both $none
          end
          i32.const 36 return
        end
        i32.const 55 return
      end
      i32.const 91 return
    end
    i32.const 0)
  (func (export "count") (param $a i32) (param $b i32) (param $begin i32) (param $end i32)
                         (result i32 i32)
    (local $people i32) (local $shared i32) (local $flags i32)
    local.get $a local.get $b call $cycle drop
    local.get $end i32.const 1440 i32.gt_u
    local.get $begin local.get $end i32.gt_u i32.or
    if unreachable end
    block $done
      loop $minute
        local.get $begin local.get $end i32.ge_u br_if $done
        local.get $a local.get $b local.get $begin call $routes
        local.tee $flags
        i32.const 3 i32.eq
        local.get $shared i32.add local.set $shared
        local.get $flags call $load
        local.get $people i32.add local.set $people
        local.get $begin i32.const 1 i32.add local.set $begin
        br $minute
      end
    end
    local.get $people local.get $shared)
  (func (export "sort") (type $pair) (param $a i32) (param $b i32) (result i32 i32)
    local.get $a local.get $b
    local.get $a local.get $b i32.gt_u
    if (type $pair)
      drop drop
      local.get $b local.get $a
    end))
