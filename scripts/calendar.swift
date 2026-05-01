#!/usr/bin/env swift
import EventKit
import Foundation

let args = CommandLine.arguments
let daysAhead = Int(args.count > 1 ? args[1] : "1") ?? 1

let store = EKEventStore()
let sema  = DispatchSemaphore(value: 0)

store.requestFullAccessToEvents { granted, error in
  guard granted else {
    print("{\"error\": \"Calendar access denied\"}")
    sema.signal()
    return
  }

  let now      = Date()
  let endDate  = Calendar.current.date(byAdding: .day, value: daysAhead, to: now)!
  let pred     = store.predicateForEvents(withStart: now, end: endDate, calendars: nil)
  let events   = store.events(matching: pred)
    .filter { !$0.isAllDay || $0.title != nil }
    .sorted { $0.startDate < $1.startDate }

  var output: [[String: String]] = []
  let fmt = ISO8601DateFormatter()
  for e in events {
    output.append([
      "title":    e.title ?? "",
      "calendar": e.calendar.title,
      "start":    fmt.string(from: e.startDate),
      "end":      fmt.string(from: e.endDate),
    ])
  }

  let json = try! JSONSerialization.data(withJSONObject: output)
  print(String(data: json, encoding: .utf8)!)
  sema.signal()
}
sema.wait()
