(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-POLICY-TYPE u101)
(define-constant ERR-INVALID-PREMIUM u102)
(define-constant ERR-INVALID-COVERAGE u103)
(define-constant ERR-INVALID-CONDITIONS u104)
(define-constant ERR-POLICY-ALREADY-EXISTS u105)
(define-constant ERR-POLICY-NOT-FOUND u106)
(define-constant ERR-INVALID-TIMESTAMP u107)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u108)
(define-constant ERR-INVALID-MAX-POLICIES u109)
(define-constant ERR-INVALID-CURRENCY u110)
(define-constant ERR-INVALID-DURATION u111)
(define-constant ERR-INVALID-UPDATE-PARAM u112)
(define-constant ERR-MAX-POLICIES-EXCEEDED u113)
(define-constant ERR-INVALID-RISK-LEVEL u114)

(define-data-var next-policy-id uint u0)
(define-data-var max-policies uint u1000)
(define-data-var authority-contract (optional principal) none)
(define-data-var creation-fee uint u1000)

(define-map policies
  uint
  {
    policy-type: (string-utf8 50),
    premium: uint,
    coverage: uint,
    conditions: (string-utf8 200),
    timestamp: uint,
    creator: principal,
    currency: (string-utf8 20),
    duration: uint,
    risk-level: uint,
    status: bool
  }
)

(define-map policies-by-type
  (string-utf8 50)
  uint)

(define-map policy-updates
  uint
  {
    update-type: (string-utf8 50),
    update-premium: uint,
    update-coverage: uint,
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-policy (id uint))
  (map-get? policies id)
)

(define-read-only (get-policy-updates (id uint))
  (map-get? policy-updates id)
)

(define-read-only (is-policy-registered (policy-type (string-utf8 50)))
  (is-some (map-get? policies-by-type policy-type))
)

(define-read-only (get-policy-count)
  (ok (var-get next-policy-id))
)

(define-private (validate-policy-type (policy-type (string-utf8 50)))
  (if (and (> (len policy-type) u0) (<= (len policy-type) u50))
      (ok true)
      (err ERR-INVALID-POLICY-TYPE))
)

(define-private (validate-premium (premium uint))
  (if (> premium u0)
      (ok true)
      (err ERR-INVALID-PREMIUM))
)

(define-private (validate-coverage (coverage uint))
  (if (> coverage u0)
      (ok true)
      (err ERR-INVALID-COVERAGE))
)

(define-private (validate-conditions (conditions (string-utf8 200)))
  (if (and (> (len conditions) u0) (<= (len conditions) u200))
      (ok true)
      (err ERR-INVALID-CONDITIONS))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-currency (currency (string-utf8 20)))
  (if (or (is-eq currency u"STX") (is-eq currency u"USD"))
      (ok true)
      (err ERR-INVALID-CURRENCY))
)

(define-private (validate-duration (duration uint))
  (if (> duration u0)
      (ok true)
      (err ERR-INVALID-DURATION))
)

(define-private (validate-risk-level (risk-level uint))
  (if (<= risk-level u100)
      (ok true)
      (err ERR-INVALID-RISK-LEVEL))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-NOT-AUTHORIZED))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-policies (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID-MAX-POLICIES))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-policies new-max)
    (ok true)
  )
)

(define-public (set-creation-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set creation-fee new-fee)
    (ok true)
  )
)

(define-public (create-policy
  (policy-type (string-utf8 50))
  (premium uint)
  (coverage uint)
  (conditions (string-utf8 200))
  (currency (string-utf8 20))
  (duration uint)
  (risk-level uint)
)
  (let
    (
      (policy-id (var-get next-policy-id))
      (max-policies-allowed (var-get max-policies))
      (authority (var-get authority-contract))
    )
    (asserts! (< policy-id max-policies-allowed) (err ERR-MAX-POLICIES-EXCEEDED))
    (try! (validate-policy-type policy-type))
    (try! (validate-premium premium))
    (try! (validate-coverage coverage))
    (try! (validate-conditions conditions))
    (try! (validate-currency currency))
    (try! (validate-duration duration))
    (try! (validate-risk-level risk-level))
    (asserts! (is-none (map-get? policies-by-type policy-type)) (err ERR-POLICY-ALREADY-EXISTS))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get creation-fee) tx-sender authority-recipient))
    )
    (map-set policies policy-id
      {
        policy-type: policy-type,
        premium: premium,
        coverage: coverage,
        conditions: conditions,
        timestamp: block-height,
        creator: tx-sender,
        currency: currency,
        duration: duration,
        risk-level: risk-level,
        status: true
      }
    )
    (map-set policies-by-type policy-type policy-id)
    (var-set next-policy-id (+ policy-id u1))
    (print { event: "policy-created", id: policy-id })
    (ok policy-id)
  )
)

(define-public (update-policy
  (policy-id uint)
  (update-type (string-utf8 50))
  (update-premium uint)
  (update-coverage uint)
)
  (let ((policy (map-get? policies policy-id)))
    (match policy
      p
      (begin
        (asserts! (is-eq (get creator p) tx-sender) (err ERR-NOT-AUTHORIZED))
        (try! (validate-policy-type update-type))
        (try! (validate-premium update-premium))
        (try! (validate-coverage update-coverage))
        (let ((existing (map-get? policies-by-type update-type)))
          (match existing
            existing-id
            (asserts! (is-eq existing-id policy-id) (err ERR-POLICY-ALREADY-EXISTS))
            (begin true)
          )
        )
        (let ((old-type (get policy-type p)))
          (if (is-eq old-type update-type)
              (ok true)
              (begin
                (map-delete policies-by-type old-type)
                (map-set policies-by-type update-type policy-id)
                (ok true)
              )
          )
        )
        (map-set policies policy-id
          {
            policy-type: update-type,
            premium: update-premium,
            coverage: update-coverage,
            conditions: (get conditions p),
            timestamp: block-height,
            creator: (get creator p),
            currency: (get currency p),
            duration: (get duration p),
            risk-level: (get risk-level p),
            status: (get status p)
          }
        )
        (map-set policy-updates policy-id
          {
            update-type: update-type,
            update-premium: update-premium,
            update-coverage: update-coverage,
            update-timestamp: block-height,
            updater: tx-sender
          }
        )
        (print { event: "policy-updated", id: policy-id })
        (ok true)
      )
      (err ERR-POLICY-NOT-FOUND)
    )
  )
)